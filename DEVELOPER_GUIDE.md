# Developer Guide

AWS Generative AI CDK Constructs are built in TypeScript using Projen (http://projen.io/). This is to support all the associated testing, code checking, and compilation for TypeScript and Python client. At the moment, there is no dedicated development container, thus you need to configure your local development environment following the steps described below.

### Pre-requisites

- An AWS account. We recommend you deploy this solution in a new account
- [AWS CLI](https://aws.amazon.com/cli/): configure your credentials

```
aws configure --profile [your-profile] 
AWS Access Key ID [None]: xxxxxx
AWS Secret Access Key [None]:yyyyyyyyyy
Default region name [None]: us-east-1 
Default output format [None]: json
```

- [Node](https://nodejs.org/en) >= v22.13.0
- [AWS CDK](https://github.com/aws/aws-cdk/releases/tag/v2.278.0) >= 2.278.0
- [Python](https://www.python.org/downloads/) >=3.9
- [Projen](https://github.com/projen/projen/releases/tag/v0.105.25) >= 0.105.25
- [Yarn](https://classic.yarnpkg.com/lang/en/docs/cli/install/) >= 1.22.19

You can use the command below to install the dependencies listed above
```
npm install -g npm aws-cdk yarn projen
```

## Preparing your Build Environment

| Action                                                                                                               |                                                                                                                                                                                                                                  |
| :--------------------------------------------------------------------------------------------------------------------- | :--------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Open the [repository](https://github.com/awslabs/generative-ai-cdk-constructs). | As you are reading this file from the repo, you are probably already there.                                                                                                                       |
| Using the "fork" button in the upper right, fork the repo into your GitHub account.                                    | Some git/GitHub expertise is assumed.                                                                            |
| Clone forked repo to your local development environment.                                                              | If you wish to work off a branch in your repository, create and clone that branch. You will create a PR back to `main` in the generative-ai-cdk-constructs repository eventually, you can do that from fork/main or fork/*branch* |
| `cd generative-ai-cdk-construct`                                                                        | This is the home directory of the repo and where you will open your text editor, run builds, etc.                                                                                                                           |
| `code .`                                                                                                             | Opens the project in VSCode. You can use the editor of your choice, just adapt this step to your specific use case.                                                                                                              |
| `npx projen install`                                                                                                         | This command will generate project files (dependencies, etc.) from the configuration file and install them.                                                                                                                      |


## Working on Your Construct


| Action                                            | Explanation                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| :-------------------------------------------------- | :---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| (optional)<br/>`git checkout -b your-branch-name` | If you're working in a different branch than main in your forked repo and haven't changed your local branch, now is a good time to do so.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| `mkdir src/patterns/<generative ai>/<construct name> `                     | Creates a dedicated folder to work on your construct.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| `cd src/patterns/<generative ai>/<construct name>`                         | Change directory to the folder where you want to change code.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| *Do all your code editing*                        | Open your code editor and create the construct or perform your edits on an existing construct. Your construct code must be located in the src folder. Put only the TypeScript files related to your construct in that folder. If you need to bundle additional code, add it to a separate folder in the root folder of this repo (see existing examples, like `lambda` and `resources` folders.) Use an existing construct as an example of the structure that is expected (architecture.png, README.md, index.ts). For the architecture diagram of your construct, please use the provided Draw.io project located in the /docs folder. Create a new tab with your construct name. Finally, export your construct in the src/index.ts file. An example of the expected project structure is provided at the end of this document. Common code containing helper functions to standardize and accelerate development is located in the src/common folder.                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| `npx projen build`                                | This is the build command for the library. It will build, lint, add license header files, and run the unit and integration tests. If you make any substantive changes to the code, you will almost certainly see some or all of the tests fail. The next section will describe how testing works in AWS Generative AI CDK Constructs and how to write, refresh, and execute tests. In the meantime, you can at least check if your code transpiles correctly without running the tests by running `npm run build`. If you've edited any modules in /core in addition to a construct, be sure to build /core before building your construct. This command also packages the constructs locally to the /dist folder. |

## Testing

AWS Generative AI CDK Constructs use three types of testing: unit testing, integration testing and documentation testing. 

- Unit testing targets specific aspects of a construct or one of the functions in the core library. The unit tests check that certain aspects of the results are correct. You can learn more about unit testing CDK constructs [here](https://docs.aws.amazon.com/cdk/latest/guide/testing.html) and [here](https://aws.amazon.com/blogs/developer/testing-infrastructure-with-the-aws-cloud-development-kit-cdk/).
- Documentation tests are verifying that the code snippets present in the main README file compile. This prevents common issues where documentation examples become outdated or contain errors. For more information, please refer to the [DOCUMENTATION_TESTING](./DOCUMENTATION_TESTING.md) guide.

All test files can be found in the /test directory under each construct (or core). You'll find two types of files in this directory:

* \*.test.ts files - these are the unit test files. All the unit tests for a construct are in a single file.
* integ.\*.ts files - these the integration test files. Each integration test gets a separate file.

When adding a new integration test:

- Add the integration test source file to the folder
- Run `npx projen` to generate the different tasks related to that new integ test `integ:test-name:*`. Integration tests are managed by the `https://www.npmjs.com/package/@aws-cdk/integ-tests-alpha` library
- Run the new command to generate the snapshot: `npx projen integ:test-name:snapshot`
- A new folder will be created under `integ/` containing the snapshot for this test

| Action            | Explanation                                |
| :------------------ | :------------------------------------------- |
| `npx projen test` | This will run all tests (unit+integration) |

You can also run specific tests with `npx projen test --testPathPattern=<addPathPattern>`. For instance: `npx projen test --testPathPattern=s3vectors`

### Deploying the integration tests without an AWS account

`npx projen test` only checks that each integration test still synthesizes to its snapshot: nothing is deployed. To check that the stacks really deploy, you can deploy them to [AWS Emulator](https://docs.aws.amazon.com/emulator/latest/userguide/what-is-service.html), a local emulator of the AWS APIs. You need [Docker](https://docs.docker.com/get-docker/), but no AWS account or credentials.

| Action | Explanation |
| :------------------ | :------------------------------------------- |
| `npx projen integ:emulator` | Starts a fresh emulator, bootstraps the CDK in it, then deploys and destroys every integration test that is not listed in `SKIP` (see below). |
| `npx projen integ:emulator guardrails graph` | Same, but only for the integration tests you name. |
| `EMULATOR_KEEP=1 npx projen integ:emulator guardrails` | Deploys without destroying and leaves the emulator running, so you can inspect the result. Run `eval "$(test/emulator.sh env)"` to point the AWS CLI and the CDK CLI of your shell at it (open a new shell to return to your own AWS settings): `aws sts get-caller-identity` must then report account `000000000000`, and `aws bedrock list-guardrails` shows the guardrail. Run `test/emulator.sh down` to stop the emulator; it also stops by itself after an hour without requests. |

Things to know:

- A green run means the emulator accepted the deployment, which catches many templates that synthesize but cannot deploy. It does not replace a deployment to a real account: fidelity varies by service, IAM policies are not evaluated the way AWS does, and some resource types are accepted without anything being created. As of release 1.0.1111, that is at least the case for `AWS::Bedrock::Agent` and `AWS::Kendra::Index`, whereas prompts, guardrails, knowledge bases, data sources, application inference profiles, Neptune Analytics graphs, SageMaker notebook instances and dashboards are really created. See the [limitations](https://docs.aws.amazon.com/emulator/latest/userguide/what-is-service.html#what-is-limits) in the user guide.
- Lambda-backed custom resources really run, but on embedded JavaScript and Python interpreters rather than Node.js and CPython. As of release 1.0.1111, a handler gets at most 30 seconds per invocation and can only reach the emulator over the network.
- The settings are at the top of [test/emulator.sh](./test/emulator.sh), each with a comment. `SKIP` lists the integration tests the emulator cannot deploy yet: naming one explicitly still runs it, and you add yours there, with the reason, if it cannot deploy. `REGIONS` lists the regions to bootstrap: add the region of your test if it is missing. `VERSION` pins the emulator release.
- The emulator runs in a Docker container that listens on `127.0.0.1:9297` only (set `EMULATOR_PORT` to use another port), with usage telemetry turned off. It keeps everything in memory, so each run starts from a clean state, and it writes the credentials of the run to `~/.aws/emulator`. To free the disk space of its image, run `docker image rm generative-ai-cdk-constructs-aws-emulator`. Images built for earlier releases stay untagged until you run `docker image prune`.
- The `integ-emulator` GitHub workflow runs the same task on every pull request to `main`, and can be started manually from the Actions tab. It is not required for merging: if it fails for a reason unrelated to your change, say so in the pull request.
- The `upgrade-emulator` GitHub workflow keeps the pin current. Every Monday it runs `test/emulator.sh upgrade` to pin the latest emulator release (AWS only patches the latest one), then deploys the integration tests on that release and, if they pass, opens a pull request. If they fail, the run fails and no pull request is opened. Before you approve the pull request, re-check `SKIP` and `REGIONS`. Make any resulting change in a pull request of your own: every run of the workflow force-pushes its branch `github-actions/upgrade-emulator`, which drops commits pushed to it.

---
## Testing Your Construct Locally

- Using the samples repository to test your locally changed constructs. This is also useful for development.

### Pre-req:

- Download the samples repository (The official samples repository https://github.com/aws-samples/generative-ai-cdk-constructs-samples includes a collection of functional use case implementations to demonstrate the usage of AWS Generative AI CDK Constructs. These can be used in the same way as architectural patterns, and can be conceptualized as an additional "higher-level" abstraction of those patterns. Those patterns (constructs) are composed together into [stacks](https://docs.aws.amazon.com/cdk/latest/guide/stacks.html), forming a "CDK app".
)

### Step 1: Building the Generative AI CDK Construct

Navigate to the [Generative AI CDK Construct Repository] (https://github.com/aws-samples/generative-ai-cdk-constructs-samples):
    Open your command line interface and change directory to the generative AI CDK construct repository.

- Execute the command ```projen build```. 
  - This command runs npx projen build and generates a .jsii file in your repository.

### Step 2: Packaging the Constructs

1. Run ```projen package:js```:
    - Execute ```projen package:js```.
      - This command creates a new .tgz package of all constructs in the dist/js folder.
    - If you want to build a package for a different language, please refer to the existing ```projen package:X``` commands after running ```projen --help```

2. Locate the TGZ File:
    - Find the generated .tgz file, typically named something like dist/js/generative-ai-cdk-constructs-0.0.0.jsii.tgz.


### Step 3: Integrating with Sample Application

1. Drag and Drop the TGZ File:
    - Drag and drop the .tgz file into your samples repository, ideally at the root like "samples/document_explorer".

2. Modify package.json in Sample Repo:
    - Open package.json in your samples repository.
    - Under dependencies, locate the entry for "@cdklabs/generative-ai-cdk-constructs".
    - Replace the existing entry with file:<path-to-tgz-file>. For example: 
    ```
...
  "dependencies": {
    "@cdklabs/generative-ai-cdk-constructs": "file:generative-ai-cdk-constructs@0.0.0.jsii.tgz",
...
    ```

### Step 4: Deploying to AWS

1. Navigate to Sample Repo Directory:
  - Change directory to your samples repository.
2. AWS CDK Deployment:
  - Ensure you are authenticated to AWS with the necessary permissions.
  - Run ```cdk deploy``` to deploy the new backend with your generative AI constructs into the AWS Cloud.
3. Verify Deployment:
  - Log into your AWS console and verify that the resources have been deployed successfully.
  - Check for any errors in the AWS CloudFormation console and address them as necessary.

### Testing and Verification

- After deployment, you may want to test the functionalities of the generative AI constructs in the AWS environment.
- Ensure all integrations and functionalities are working as expected.

## Project structure

For each new pattern, ensure:
- that you export it from the main [index.ts](./src/index.ts) file as a named export to avoid name collisions and ensure that the underlying tools can process correctly the documentation
- have a single main README.md

```md
|--projenrc/ (Contains additional projen configuration)
|--docs/ (Contains architecture diagrams for the constructs)
|--lambda/ (Contains lambdas implementation used by constructs, typically custom resources)
|--layer/ (Lambda layers used by some constructs)
|--resources (If you need additional resources packaged with your library)
|--rosetta
    |--default-<module-name>.ts-fixture (template files that provide the necessary imports and boilerplate code for examples in readme.md)
|--src/ (Source .ts files)
    |--common/ (Common code reused across constructs)
        |--helpers
            |-- README.md (Documentation for helper functions)
            |-- *-helper.ts (Helper source file)
    |--cdk-lib/ (Constructs source files are here. These constructs are direct abstractions over L1 CDK Constructs, typically L2 Constructs)
        |--<module-name>
            |--index.ts (Construct source file)
            |--README.md (Construct documentation)
            |--perms.ts (permissions)
            |--<construct>.ts (various ts source files)
    |--patterns/gen-ai/ (Constructs source files are here. These constructs are higher level abstractions over L1 CDK Constructs, typically L3 Constructs)
        |--<module-name>
            |--index.ts (Construct source file)
            |--README.md (Construct documentation)
            |--perms.ts (permissions)
            |--<construct>.ts (various ts source files)
    |--index.ts (export constructs)
|--test/ (Source .ts test files)
    |--cdk-lib/ (Constructs unit test source files for cdk-lib)
    |--patterns/gen-ai/ (Constructs unit and integration tests source files are here for patterns)
        |--<module-name>
            |--<construct>.test.ts (Construct source test file)
            |--integ-tests/
                |--<testname>.integ.ts (Construct source integration test file)
    |--common (Common utilities source test files)
    |--integ/ (integration tests source files for cdk-lib constructs)
        |--<testname>.integ.ts (Construct source integration test file)
```

&copy; Copyright Amazon.com, Inc. or its affiliates. All Rights Reserved.
