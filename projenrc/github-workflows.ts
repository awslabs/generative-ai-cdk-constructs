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

import { AwsCdkConstructLibrary } from 'projen/lib/awscdk';
import { Job, JobPermission } from 'projen/lib/github/workflows-model';
import { buildUpgradePRJob } from './github-jobs';

/**
 * https://github.com/aws/aws-cdk/blob/main/.github/workflows/repo-metrics.yml
 * GitHub action that runs monthly to report on metrics for issues and PRs created last month.
 * @param project AwsCdkConstructLibrary
 */
export function buildMonthlyIssuesMetricsWorkflow(project: AwsCdkConstructLibrary) {
  const buildjob: Job = {
    permissions: {
      issues: JobPermission.WRITE,
      pullRequests: JobPermission.READ,
    },
    if: "github.repository == 'awslabs/generative-ai-cdk-constructs'",
    runsOn: ['ubuntu-latest'],
    name: 'metrics',
    steps: [
      {
        name: 'Get dates for last month',
        run: [
          '# Calculate the first day of the previous month',
          'first_day=$(date -d "last month" +%Y-%m-01)',
          '# Calculate the last day of the previous month',
          'last_day=$(date -d "$first_day +1 month -1 day" +%Y-%m-%d)',
          '# Set an environment variable with the date range',
          'echo "$first_day..$last_day"',
          'echo "last_month=$first_day..$last_day" >> "$GITHUB_ENV"',
        ].join('\n'),
      },
      {
        name: 'Report on issues',
        uses: 'github/issue-metrics@v2',
        env:
        {
          GH_TOKEN: '${{ secrets.PROJEN_GITHUB_TOKEN }}',
          SEARCH_QUERY: 'repo:awslabs/generative-ai-cdk-constructs is:issue created:${{ env.last_month }} -reason:"not planned"',
        },
      },
      {
        name: 'Create report for issues',
        uses: 'peter-evans/create-issue-from-file@v4',
        with:
        {
          'title': 'Monthly issue metrics report',
          'token': '${{ secrets.PROJEN_GITHUB_TOKEN }}',
          'content-filepath': './issue_metrics.md',
          'assignees': 'krokoko',
          'labels': 'auto-approve',
        },
      },
      {
        name: 'Report on PRs',
        uses: 'github/issue-metrics@v2',
        env:
        {
          GH_TOKEN: '${{ secrets.PROJEN_GITHUB_TOKEN }}',
          SEARCH_QUERY: 'repo:awslabs/generative-ai-cdk-constructs is:pr created:${{ env.last_month }} -is:draft',
        },
      },
      {
        name: 'Create report for PRs',
        uses: 'peter-evans/create-issue-from-file@v4',
        with:
        {
          'title': 'Monthly issue metrics report',
          'token': '${{ secrets.PROJEN_GITHUB_TOKEN }}',
          'content-filepath': './issue_metrics.md',
          'assignees': 'krokoko',
          'labels': 'auto-approve',
        },
      },
    ],
  };

  if (project.github) {
    const workflow = project.github.addWorkflow('monthly-repo-metrics');
    if (workflow) {
      workflow.on({
        workflowDispatch: {},
        schedule: [
          { cron: '0 2 1 * *' },
        ],
      });
      workflow.addJobs({ build: buildjob });
    }
  }
}

/**
 * https://github.com/aws/aws-cdk/blob/main/.github/workflows/auto-approve.yml
 * Approves merging PRs with the auto-approve label.
 *
 * Runs on `pull_request`, not `pull_request_target`: GitHub blocks `pull_request_target` by default on
 * public repositories since 2026-12-02 (https://gh.io/securely-using-pull_request_target).
 * The label is only ever put on pull requests from branches of this repository (the upgrade-main,
 * upgrade-emulator and code-generation workflows), and those keep a token that can approve under `pull_request`.
 * A pull request from a fork gets a read-only token, so this job fails if the label is added to one.
 * @param project AwsCdkConstructLibrary
 */
export function buildAutoApproveWorkflow(project: AwsCdkConstructLibrary) {
  const autoapprove: Job = {
    runsOn: ['ubuntu-latest'],
    if: "contains(github.event.pull_request.labels.*.name, 'auto-approve')",
    permissions: {
      pullRequests: JobPermission.WRITE,
    },
    steps: [
      {
        uses: 'hmarr/auto-approve-action@v4.0.0',
        with: {
          'github-token': '${{ secrets.GITHUB_TOKEN }}',
          'review-message': 'Auto approved automated PR',
        },
      },
    ],
  };

  if (project.github) {
    const workflow = project.github.addWorkflow('auto-approve');
    if (workflow) {
      workflow.on({
        pullRequest: {
          // Only the events after which an approval may be due: the pull request is opened, reopened or
          // labelled, or receives a push (branch protection then dismisses the previous approval).
          // Under `pull_request` any other event would only add a run that waits for a maintainer on
          // pull requests from forks of external contributors.
          types: ['labeled', 'opened', 'synchronize', 'reopened'],
        },
      });
      workflow.addJobs({ 'auto-approve': autoapprove });
    }
  }
}

/**
 * https://github.com/oss-review-toolkit/ort-ci-github-action
 * Runs ORT toolkit on the repository.
 * @param project AwsCdkConstructLibrary
 */
export function buildOrtToolkitWorkflow(project: AwsCdkConstructLibrary) {
  const orttoolkit: Job = {
    runsOn: ['ubuntu-latest'],
    permissions: {
      contents: JobPermission.WRITE,
    },
    steps: [
      {
        name: 'Checkout project',
        uses: 'actions/checkout@v5',
      },
      {
        name: 'Run GitHub Action for ORT',
        uses: 'oss-review-toolkit/ort-ci-github-action@7f23c1f8d169dad430e41df223d3b8409c7a156e',
        with: {
          'allow-dynamic-versions': 'true',
          'ort-cli-args': '-P ort.forceOverwrite=true -P ort.enableRepositoryPackageConfigurations=true -P ort.enableRepositoryPackageCurations=true --stacktrace',
        },
      },
    ],
  };

  if (project.github) {
    const workflow = project.github.addWorkflow('ort-toolkit');
    if (workflow) {
      workflow.on({
        // push: {
        //   branches: [
        //     'main',
        //   ],
        // },
        workflowDispatch: {},
      });
      workflow.addJobs({ ort: orttoolkit });
    }
  }
}

/**
 * https://semgrep.dev/docs/semgrep-ci/sample-ci-configs/#sample-github-actions-configuration-file
 * Runs Semgrep on the repository.
 * @param project AwsCdkConstructLibrary
 */
export function runSemGrepWorkflow(project: AwsCdkConstructLibrary) {
  const semgrep: Job = {
    name: 'semgrep/ci',
    runsOn: ['ubuntu-latest'],
    container: {
      image: 'semgrep/semgrep',
    },
    permissions: {
      contents: JobPermission.READ,
      pullRequests: JobPermission.READ,
      securityEvents: JobPermission.WRITE,
      actions: JobPermission.READ,
    },
    if: "(github.actor != 'dependabot[bot]')",

    steps: [
      {
        name: 'Checkout project',
        uses: 'actions/checkout@v4',
      },
      {
        name: 'Run Semgrep CI',
        run: 'semgrep scan --verbose --json --output=semgrep.json',
      },
      {
        name: 'Store Semgrep as Artifact',
        uses: 'actions/upload-artifact@v4.6.2',
        with: {
          name: 'semgrep.json',
          path: 'semgrep.json',
          overwrite: true,
        },
      },
      // `awslabs` has the Advanced Security disabled.
      // {
      //   name: 'Upload SARIF file for GitHub Advanced Security Dashboard',
      //   uses: 'github/codeql-action/upload-sarif@v2',
      //   with: {
      //     sarif_file: 'semgrep.sarif',
      //   },
      //   if: 'always()',
      // },
    ],
  };

  if (project.github) {
    const workflow = project.github.addWorkflow('semgrep');
    if (workflow) {
      workflow.on({
        pullRequest: {},
        workflowDispatch: {
        },
        push: {
          branches: [
            'main',
          ],
        },
        schedule: [
          { cron: '20 17 * * *' },
        ],
      });
      workflow.addJobs({
        semgrep: semgrep,
      });
    }
  }
}

/**
 * https://github.com/mdegis/bandit-action
 * Runs Bandit on the repository.
 * @param project AwsCdkConstructLibrary
 */
export function runBanditWorkflow(project: AwsCdkConstructLibrary) {
  const bandit: Job = {
    name: 'bandit/ci',
    runsOn: ['ubuntu-latest'],
    // container: {
    //   image: 'semgrep/semgrep',
    // },
    permissions: {
      contents: JobPermission.READ,
      pullRequests: JobPermission.READ,
      securityEvents: JobPermission.WRITE,
      actions: JobPermission.READ,
    },
    if: "(github.actor != 'dependabot[bot]')",

    steps: [
      {
        name: 'Checkout project',
        uses: 'actions/checkout@v5',
      },
      {
        name: 'Setup Python',
        uses: 'actions/setup-python@v6',
        with: {
          'python-version': '3.x',
        },
      },
      {
        name: 'Run Bandit',
        run: 'pip install bandit && bandit --recursive --format html --output bandit-report.html --exit-zero .',
      },
      {
        name: 'Store Bandit as Artifact',
        uses: 'actions/upload-artifact@v4.6.2',
        with: {
          name: 'bandit-report.html',
          path: 'bandit-report.html',
          overwrite: true,
        },
      },
      // `awslabs` has the Advanced Security disabled.
      // {
      //   name: 'Upload SARIF file for GitHub Advanced Security Dashboard',
      //   uses: 'github/codeql-action/upload-sarif@v2',
      //   with: {
      //     sarif_file: 'semgrep.sarif',
      //   },
      //   if: 'always()',
      // },
    ],
  };

  if (project.github) {
    const workflow = project.github.addWorkflow('bandit');
    if (workflow) {
      workflow.on({
        pullRequest: {},
        workflowDispatch: {
        },
        push: {
          branches: [
            'main',
          ],
        },
        schedule: [
          { cron: '20 17 * * *' },
        ],
      });
      workflow.addJobs({
        bandit: bandit,
      });
    }
  }
}

/**
 * https://commitlint.js.org/#/guides-ci-setup
 * Runs commitlint on the repository.
 * @param project AwsCdkConstructLibrary
 */
export function runCommitLintWorkflow(project: AwsCdkConstructLibrary) {
  const commitlint: Job = {
    name: 'commitlint/ci',
    runsOn: ['ubuntu-latest'],
    permissions: {
      contents: JobPermission.READ,
      pullRequests: JobPermission.READ,
      securityEvents: JobPermission.WRITE,
      actions: JobPermission.READ,
    },
    if: "(github.actor != 'dependabot[bot]')",

    steps: [
      {
        name: 'Checkout project',
        uses: 'actions/checkout@v5',
        with: {
          'fetch-depth': '0',
        },
      },
      {
        name: 'Setup Node',
        uses: 'actions/setup-node@v5',
        with: {
          'node-version': '22.x',
        },
      },
      {
        name: 'Install CommitLint',
        run: 'npm install -g @commitlint/config-conventional commitlint',
      },
      {
        name: 'Validate Current Commit',
        if: "github.event_name == 'push'",
        run: 'npx commitlint --from HEAD~1 --to HEAD --verbose',
        shell: 'bash',
      },
      {
        name: 'Validate PR commits with commitlint',
        if: "github.event_name == 'pull_request'",
        run: 'npx commitlint --from ${{ github.event.pull_request.head.sha }}~${{ github.event.pull_request.commits }} --to ${{ github.event.pull_request.head.sha }} --verbose',
        shell: 'bash',
      },
    ],
  };

  if (project.github) {
    const workflow = project.github.addWorkflow('commitlint');
    if (workflow) {
      workflow.on({
        pullRequest: {},
        workflowDispatch: {},
        push: {},
      });
      workflow.addJobs({
        commitlint: commitlint,
      });
    }
  }
}

/**
 * Runs the code generation step to update the list of available JumpStart models, and DLC images.
 * Uses https://github.com/aws-actions/configure-aws-credentials to authenticate against AWS
 * @param project AwsCdkConstructLibrary
 */
export function buildCodeGenerationWorkflow(project: AwsCdkConstructLibrary) {
  const CREATE_PATCH_STEP_ID = 'create_patch';
  const PATCH_CREATED_OUTPUT = 'patch_created';

  // First job to run the code generation step
  const generate: Job = {
    name: 'Code generation',
    runsOn: ['ubuntu-latest'],
    permissions: {
      idToken: JobPermission.WRITE, // needed to interact with GitHub's OIDC Token endpoint.
      contents: JobPermission.READ,
    },
    outputs: {
      [PATCH_CREATED_OUTPUT]: {
        stepId: CREATE_PATCH_STEP_ID,
        outputName: PATCH_CREATED_OUTPUT,
      },
    },
    steps: [
      {
        name: 'Checkout project',
        uses: 'actions/checkout@v5',
        with: {
          ref: 'main',
        },
      },
      {
        name: 'Setup Node.js',
        uses: 'actions/setup-node@v5',
        with: {
          'node-version': '22.x',
        },
      },
      {
        name: 'Install dependencies',
        run: 'yarn install --check-files --frozen-lockfile',
      },
      {
        name: 'Setup AWS credentials',
        uses: 'aws-actions/configure-aws-credentials@v4.0.2',
        with: {
          'role-to-assume': '${{ secrets.AWS_ROLE_ARN_TO_ASSUME }}',
          'aws-region': '${{ vars.AWS_REGION }}',
          'role-duration-seconds': 7200,
          'mask-aws-account-id': true,
        },
      },
      {
        name: 'Run code generation',
        run: 'npx projen generate-models-containers',
      },
      {
        name: 'Find mutations',
        id: CREATE_PATCH_STEP_ID,
        run: [
          'git add .',
          'if git diff --staged --quiet; then',
          '  echo "No changes detected"',
          'else',
          '  git diff --staged --patch > repo.patch',
          '  echo "patch_created=true" >> $GITHUB_OUTPUT',
          'fi',
        ].join('\n'),
        shell: 'bash',
      },
      {
        name: 'Upload patch',
        if: `steps.${CREATE_PATCH_STEP_ID}.outputs.${PATCH_CREATED_OUTPUT}`,
        uses: 'actions/upload-artifact@v4.6.2',
        with: {
          name: 'repo.patch',
          path: 'repo.patch',
          overwrite: true,
        },
      },
    ],
  };

  // second job to create a PR if any changes were detected
  const pr: Job = {
    name: 'Create Pull Request',
    needs: ['generate'],
    runsOn: ['ubuntu-latest'],
    permissions: {
      contents: JobPermission.READ,
    },
    if: '${{ needs.generate.outputs.patch_created }}',
    steps: [
      {
        name: 'Checkout',
        uses: 'actions/checkout@v5',
        with: {
          ref: 'main',
        },
      },
      {
        name: 'Download patch',
        uses: 'actions/download-artifact@v5',
        with: {
          name: 'repo.patch',
          path: '${{ runner.temp }}',
        },
      },
      {
        name: 'Apply patch',
        run: '[ -s ${{ runner.temp }}/repo.patch ] && git apply ${{ runner.temp }}/repo.patch || echo "Empty patch. Skipping."',
      },
      {
        name: 'Set git identity',
        run: [
          'git config user.name "github-actions[bot]"',
          'git config user.email "41898282+github-actions[bot]@users.noreply.github.com"',
        ].join('\n'),
      },
      {
        name: 'Create Pull Request',
        id: 'create-pr',
        uses: 'peter-evans/create-pull-request@v7.0.6',
        with: {
          'token': '${{ secrets.PROJEN_GITHUB_TOKEN }}',
          'commit-message': [
            'chore(deps): upgrade list of models and DLC images',

            'Upgrade list of models and DLC images. See details in [workflow run].',

            '[Workflow Run]: ${{ github.server_url }}/${{ github.repository }}/actions/runs/${{ github.run_id }}',

            '------',

            '*Automatically created by projen via the "code-generation" workflow*',
          ].join('\n'),
          'branch': 'github-actions/code-generation',
          'title': 'chore(deps): upgrade list of models and DLC images',
          'body': [
            'Upgrade list of models and DLC images. See details in [workflow run].',
            '[Workflow Run]: ${{ github.server_url }}/${{ github.repository }}/actions/runs/${{ github.run_id }}',
            '------',

            '*Automatically created by projen via the "code-generation" workflow*',
          ].join('\n'),
          'author': 'github-actions[bot] <41898282+github-actions[bot]@users.noreply.github.com>',
          'committer': 'github-actions[bot] <41898282+github-actions[bot]@users.noreply.github.com>',
          'signoff': true,
          'labels': 'auto-approve',
        },
      },
    ],
  };

  if (project.github) {
    const workflow = project.github.addWorkflow('code-generation');
    if (workflow) {
      workflow.on({
        workflowDispatch: {},
        schedule: [
          { cron: '0 0 * * *' },
        ],
      });
      workflow.addJobs({ generate: generate, pr: pr });
    }
  }
}

/**
 * Deploys and destroys the integration tests on a local AWS Emulator
 * (https://docs.aws.amazon.com/emulator/latest/userguide/). Needs no AWS account or secrets.
 * Runs on every pull request to main and can be started manually. It is informational: do not add it
 * to the required status checks, because emulator fidelity varies by service.
 * @param project AwsCdkConstructLibrary
 */
export function runEmulatorIntegWorkflow(project: AwsCdkConstructLibrary) {
  const integ: Job = {
    name: 'Deploy integration tests on AWS Emulator',
    runsOn: ['ubuntu-latest'],
    timeoutMinutes: 30,
    permissions: {
      contents: JobPermission.READ,
    },
    steps: [
      {
        name: 'Checkout project',
        uses: 'actions/checkout@v5',
      },
      {
        name: 'Setup Node',
        uses: 'actions/setup-node@v5',
        with: {
          'node-version': '22.x',
        },
      },
      {
        name: 'Install dependencies',
        run: 'yarn install --check-files --frozen-lockfile',
      },
      {
        name: 'Deploy and destroy the integration tests on AWS Emulator',
        run: 'npx projen integ:emulator',
      },
    ],
  };

  if (project.github) {
    const workflow = project.github.addWorkflow('integ-emulator');
    if (workflow) {
      workflow.on({
        pullRequest: { branches: ['main'] },
        workflowDispatch: {},
      });
      workflow.addJobs({ 'integ-emulator': integ });
    }
  }
}

/**
 * Moves the AWS Emulator release pinned in test/emulator.sh to the latest one, every week: AWS publishes
 * several releases a day and only patches the latest. The pull request is only opened when the
 * integration tests deploy on the new release, and the integ-emulator workflow then runs them on it again.
 * @param project AwsCdkConstructLibrary
 */
export function buildEmulatorUpgradeWorkflow(project: AwsCdkConstructLibrary) {
  const CREATE_PATCH_STEP_ID = 'create_patch';
  const PATCH_CREATED_OUTPUT = 'patch_created';

  const upgrade: Job = {
    name: 'Upgrade AWS Emulator',
    runsOn: ['ubuntu-latest'],
    timeoutMinutes: 30,
    permissions: {
      contents: JobPermission.READ,
    },
    outputs: {
      [PATCH_CREATED_OUTPUT]: {
        stepId: CREATE_PATCH_STEP_ID,
        outputName: PATCH_CREATED_OUTPUT,
      },
    },
    steps: [
      {
        name: 'Checkout project',
        uses: 'actions/checkout@v5',
        with: {
          ref: 'main',
        },
      },
      {
        name: 'Setup Node',
        uses: 'actions/setup-node@v5',
        with: {
          'node-version': '22.x',
        },
      },
      {
        name: 'Install dependencies',
        run: 'yarn install --check-files --frozen-lockfile',
      },
      {
        name: 'Pin the latest AWS Emulator release',
        run: 'bash test/emulator.sh upgrade',
      },
      {
        // Only the pin goes to the pull request, whatever the integration tests below leave behind.
        name: 'Find mutations',
        id: CREATE_PATCH_STEP_ID,
        run: `git diff --patch --exit-code -- test/emulator.sh > repo.patch || echo "${PATCH_CREATED_OUTPUT}=true" >> "$GITHUB_OUTPUT"`,
        shell: 'bash',
      },
      {
        name: 'Deploy and destroy the integration tests on the new release',
        if: `steps.${CREATE_PATCH_STEP_ID}.outputs.${PATCH_CREATED_OUTPUT}`,
        run: 'npx projen integ:emulator',
      },
      {
        name: 'Upload patch',
        if: `steps.${CREATE_PATCH_STEP_ID}.outputs.${PATCH_CREATED_OUTPUT}`,
        uses: 'actions/upload-artifact@v4.6.2',
        with: {
          name: 'repo.patch',
          path: 'repo.patch',
          overwrite: true,
        },
      },
    ],
  };

  if (project.github) {
    const workflow = project.github.addWorkflow('upgrade-emulator');
    if (workflow) {
      workflow.on({
        workflowDispatch: {},
        schedule: [
          { cron: '0 1 * * 1' }, // every Monday
        ],
      });
      workflow.addJobs({
        upgrade: upgrade,
        pr: buildUpgradePRJob(
          'upgrade-emulator',
          'chore(deps): upgrade aws emulator',
          // One short line each: commitlint rejects a commit message with a line of more than 100 characters,
          // and buildUpgradePRJob appends " See details in [workflow run]." to the last one.
          [
            'Upgrades the AWS Emulator release pinned in test/emulator.sh. The integration tests deploy on it.',
            'Before approving, re-check SKIP and REGIONS in that file against the release notes.',
            'If VERSION moves to a new minor or major version, read the release notes of that version first.',
            'To change anything, open a pull request of your own: the next run overwrites this branch.',
            'Release notes: https://github.com/aws/aws-emulator/releases.',
          ].join('\n'),
        ),
      });
    }
  }
}
