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

import { Job, JobPermission } from 'projen/lib/github/workflows-model';

/**
 * GitHub job that opens a pull request, labelled auto-approve, from the patch uploaded by the `upgrade`
 * job of the same workflow. With its defaults it replaces the job Projen creates in the upgrade-main
 * workflow: it takes the same steps, and adds the label.
 * @param workflow name of the workflow, which also names the branch of the pull request
 * @param title title of the pull request and of its commit
 * @param description text that opens the body of the pull request and of its commit message;
 * " See details in [workflow run]." is appended to its last line
 */
export function buildUpgradePRJob(
  workflow = 'upgrade-main',
  title = 'chore(deps): upgrade dependencies',
  description = 'Upgrades project dependencies.',
) {
  const pr: Job = {
    name: 'Create Pull Request',
    needs: ['upgrade'],
    runsOn: ['ubuntu-latest'],
    permissions: {
      contents: JobPermission.READ,
    },
    if: '${{ needs.upgrade.outputs.patch_created }}',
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
        uses: 'peter-evans/create-pull-request@v7',
        with: {
          'token': '${{ secrets.PROJEN_GITHUB_TOKEN }}',
          'commit-message': [
            `${title}\n`,

            `${description} See details in [workflow run].\n`,

            '[Workflow Run]: ${{ github.server_url }}/${{ github.repository }}/actions/runs/${{ github.run_id }}\n',

            '------\n',

            `*Automatically created by projen via the "${workflow}" workflow*`,
          ].join('\n'),
          'branch': `github-actions/${workflow}`,
          'title': title,
          'body': [
            `${description} See details in [workflow run].\n`,
            '[Workflow Run]: ${{ github.server_url }}/${{ github.repository }}/actions/runs/${{ github.run_id }}\n',
            '------\n',

            `*Automatically created by projen via the "${workflow}" workflow*`,
          ].join('\n'),
          'author': 'github-actions[bot] <41898282+github-actions[bot]@users.noreply.github.com>',
          'committer': 'github-actions[bot] <41898282+github-actions[bot]@users.noreply.github.com>',
          'signoff': true,
          'labels': 'auto-approve',
        },
      },
    ],
  };

  return pr;
}
