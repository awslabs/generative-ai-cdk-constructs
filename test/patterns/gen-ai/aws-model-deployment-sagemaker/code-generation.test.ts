/**
 *  Copyright Amazon.com, Inc. or its affiliates. All Rights Reserved.
 *
 *  Licensed under the Apache License, Version 2.0 (the "License"). You may not use this file except in compliance
 *  with the License. A copy of the License is located at
 *
 *      http://www.apache.org/licenses/LICENSE-2.0
 *
 *  or in the 'license' file accompanying this file. This file is distributed on an 'AS IS' BASIS, WITHOUT WARRANTIES
 *  OR CONDITIONS OF ANY KIND, express or implied. See the License for the specific language governing permissions
 *  and limitations under the License.
 */

import { EventEmitter } from 'events';
import https from 'https';
import childProcess from 'node:child_process';
import { generateDLCContainerImages } from '../../../../src/patterns/gen-ai/aws-model-deployment-sagemaker/code-generation/generate-dlc-container-images';
import { download_data } from '../../../../src/patterns/gen-ai/aws-model-deployment-sagemaker/code-generation/generate-jumpstart-models';
import { GenerateUtils } from '../../../../src/patterns/gen-ai/aws-model-deployment-sagemaker/code-generation/generate-utils';

const CODE_GENERATION = '../../../../src/patterns/gen-ai/aws-model-deployment-sagemaker/code-generation';

describe('JumpStart and DLC code generation', () => {
  afterEach(() => {
    jest.restoreAllMocks();
  });

  test('skips a spec without hosting_ecr_specs instead of failing', async () => {
    const manifest = [
      { model_id: 'model-without-container', version: '1.0.0', spec_key: 'model-without-container.json' },
      { model_id: 'huggingface-llm-model', version: '1.0.0', spec_key: 'huggingface-llm-model.json' },
    ];
    const specs: { [specKey: string]: object } = {
      'model-without-container.json': {
        deprecated: false,
        hosting_artifact_key: 'artifacts/',
        inference_environment_variables: [],
      },
      'huggingface-llm-model.json': {
        deprecated: false,
        hosting_ecr_specs: { framework: 'huggingface-llm' },
        hosting_artifact_key: 'artifacts/',
        inference_environment_variables: [],
      },
    };
    jest.spyOn(console, 'log').mockImplementation(() => {});
    jest.spyOn(GenerateUtils, 'downloadJSON').mockImplementation(async (url) => {
      const key = String(url).split('/').pop()!;
      return [key === 'models_manifest.json' ? manifest : specs[key]];
    });
    const writeFile = jest.spyOn(GenerateUtils, 'writeFileSyncWithDirs').mockImplementation(() => {});

    await download_data();

    const cachedModels = JSON.parse(writeFile.mock.calls[0][1] as string);
    expect(Object.keys(cachedModels)).toEqual(['huggingface-llm-model']);
  });

  test('a date-stamped rebuild of a DLC image does not become a constant of its own', async () => {
    jest.spyOn(console, 'log').mockImplementation(() => {});
    jest.spyOn(childProcess, 'execSync').mockReturnValue(Buffer.from('token'));
    jest.spyOn(GenerateUtils, 'downloadJSON').mockImplementation(async (options) => {
      const tags = JSON.stringify(options).includes('/huggingface-pytorch-inference/')
        ? ['2.11.0-transformers5.22.1-amzn2023', '2.11.0-transformers5.22.1-amzn2023-20261204']
        : [];
      return [{ tags }, { headers: {} }];
    });
    const writeFile = jest.spyOn(GenerateUtils, 'writeFileSyncWithDirs').mockImplementation(() => {});

    await generateDLCContainerImages();

    const generatedSource = writeFile.mock.calls[0][1] as string;
    expect(generatedSource.match(/public static readonly \w+/g)).toEqual([
      'public static readonly HUGGINGFACE_PYTORCH_INFERENCE_2_11_0_TRANSFORMERS5_22_1_AMZN2023',
    ]);
  });

  test('downloadJSON returns the data when a retry succeeds', async () => {
    jest.spyOn(console, 'log').mockImplementation(() => {});
    const statusCodes = [500, 200];
    jest.spyOn(https, 'get').mockImplementation(((_options: unknown, callback: (response: any) => void) => {
      const response: any = new EventEmitter();
      response.statusCode = statusCodes.shift();
      response.setEncoding = () => {};
      callback(response);
      if (response.statusCode === 200) {
        response.emit('data', '{"tags":[]}');
        response.emit('end');
      }
      return { end: () => {} };
    }) as any);

    const [data] = await GenerateUtils.downloadJSON('https://example.com/data.json');

    expect(data).toEqual({ tags: [] });
  });

  test('the entry point reports a failed generation through its exit code', async () => {
    const previousExitCode = process.exitCode;
    jest.spyOn(console, 'error').mockImplementation(() => {});
    jest.doMock(`${CODE_GENERATION}/generate-jumpstart-models`, () => ({
      generateJumpStartModels: jest.fn().mockRejectedValue(new Error('generation failed')),
    }));
    jest.doMock(`${CODE_GENERATION}/generate-dlc-container-images`, () => ({
      generateDLCContainerImages: jest.fn(),
    }));

    try {
      // Loads and runs the entry point; its two generators resolve to the mocks above.
      jest.requireActual(`${CODE_GENERATION}/index`);
      await new Promise((resolve) => setImmediate(resolve));

      expect(process.exitCode).toBe(1);
    } finally {
      process.exitCode = previousExitCode;
    }
  });
});
