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

import { generateDLCContainerImages } from './generate-dlc-container-images';
import { generateJumpStartModels } from './generate-jumpstart-models';

async function main() {
  await generateJumpStartModels();
  await generateDLCContainerImages();
}

main().catch((e) => {
  // eslint-disable-next-line no-console
  console.error(e);
  // Fail the `generate-models-containers` task. Without this the script exits with code 0 and the
  // code-generation workflow carries on as if the models and DLC images had been refreshed.
  process.exitCode = 1;
});
