#
# Copyright Amazon.com, Inc. or its affiliates. All Rights Reserved.
#
# Licensed under the Apache License, Version 2.0 (the "License"). You may not use this file except in compliance
# with the License. A copy of the License is located at
#
#    http://www.apache.org/licenses/LICENSE-2.0
#
# or in the 'license' file accompanying this file. This file is distributed on an 'AS IS' BASIS, WITHOUT WARRANTIES
# OR CONDITIONS OF ANY KIND, express or implied. See the License for the specific language governing permissions
# and limitations under the License.
#

"""
Unit tests of the auto-delete handler. Run them from this Lambda's directory with `python -m pytest`
(needs boto3 and pytest).

The S3 Vectors client is stubbed with botocore's Stubber, which checks every request and every canned
response against the service model: a handler that reads the wrong field or error code fails here.
"""

from contextlib import contextmanager
from datetime import datetime
from unittest.mock import patch

import boto3
import pytest
from botocore.exceptions import ClientError
from botocore.stub import Stubber

from custom_resources import on_event

BUCKET = "my-bucket"
BUCKET_ARN = f"arn:aws:s3vectors:us-east-1:123456789012:bucket/{BUCKET}"
NOW = datetime(2026, 1, 1)
DELETE_EVENT = {
    "RequestType": "Delete",
    "PhysicalResourceId": f"s3vectors-auto-delete-{BUCKET}",
    "ResourceProperties": {"BucketName": BUCKET},
}


@contextmanager
def stubbed_s3vectors():
    """Makes the handler use a stubbed client, and checks that it made exactly the expected calls."""
    client = boto3.client(
        "s3vectors", region_name="us-east-1", aws_access_key_id="test", aws_secret_access_key="test"
    )
    with patch("boto3.client", return_value=client), Stubber(client) as stubber:
        yield stubber
        stubber.assert_no_pending_responses()


def expect_bucket_with_tags(stubber, tags):
    stubber.add_response(
        "get_vector_bucket",
        {"vectorBucket": {"vectorBucketName": BUCKET, "vectorBucketArn": BUCKET_ARN, "creationTime": NOW}},
        {"vectorBucketName": BUCKET},
    )
    stubber.add_response("list_tags_for_resource", {"tags": tags}, {"resourceArn": BUCKET_ARN})


def index(name):
    return {
        "vectorBucketName": BUCKET,
        "indexName": name,
        "indexArn": f"{BUCKET_ARN}/index/{name}",
        "creationTime": NOW,
    }


def test_delete_removes_every_index_of_a_tagged_bucket():
    with stubbed_s3vectors() as stubber:
        expect_bucket_with_tags(stubber, {"aws-cdk:auto-delete-objects": "true"})
        stubber.add_response(
            "list_indexes", {"indexes": [index("index-a")], "nextToken": "page-2"}, {"vectorBucketName": BUCKET}
        )
        stubber.add_response(
            "list_indexes", {"indexes": [index("index-b")]}, {"vectorBucketName": BUCKET, "nextToken": "page-2"}
        )
        stubber.add_response("delete_index", {}, {"vectorBucketName": BUCKET, "indexName": "index-a"})
        # an index that disappeared in the meantime is not an error
        stubber.add_client_error(
            "delete_index", "NotFoundException", expected_params={"vectorBucketName": BUCKET, "indexName": "index-b"}
        )

        response = on_event(DELETE_EVENT, None)

    assert response["Data"]["DeletedCount"] == 1
    # the provider framework rejects a Delete response with another physical resource id
    assert response["PhysicalResourceId"] == DELETE_EVENT["PhysicalResourceId"]


@pytest.mark.parametrize("tags", [{}, {"aws-cdk:auto-delete-objects": "false"}, {"another-tag": "true"}])
def test_delete_keeps_the_indexes_of_a_bucket_without_the_tag(tags):
    with stubbed_s3vectors() as stubber:
        expect_bucket_with_tags(stubber, tags)

        # any further call, such as ListIndexes or DeleteIndex, fails: the stub has no response left
        response = on_event(DELETE_EVENT, None)

    assert "DeletedCount" not in response["Data"]
    assert response["PhysicalResourceId"] == DELETE_EVENT["PhysicalResourceId"]


def test_delete_fails_when_an_index_cannot_be_deleted():
    with stubbed_s3vectors() as stubber:
        expect_bucket_with_tags(stubber, {"aws-cdk:auto-delete-objects": "true"})
        stubber.add_response("list_indexes", {"indexes": [index("index-a")]}, {"vectorBucketName": BUCKET})
        stubber.add_client_error("delete_index", "AccessDeniedException")

        # reporting success here would leave a bucket that CloudFormation cannot delete
        with pytest.raises(ClientError):
            on_event(DELETE_EVENT, None)


@pytest.mark.parametrize("request_type", ["Create", "Update"])
def test_create_and_update_never_call_s3_vectors(request_type):
    with stubbed_s3vectors():  # no canned response: any S3 Vectors call fails
        on_event({**DELETE_EVENT, "RequestType": request_type}, None)


def test_delete_succeeds_when_the_bucket_is_already_gone():
    with stubbed_s3vectors() as stubber:
        stubber.add_client_error("get_vector_bucket", "NotFoundException")

        response = on_event(DELETE_EVENT, None)

    assert response["PhysicalResourceId"] == DELETE_EVENT["PhysicalResourceId"]


def test_delete_fails_when_the_tag_cannot_be_read():
    with stubbed_s3vectors() as stubber:
        stubber.add_response(
            "get_vector_bucket",
            {"vectorBucket": {"vectorBucketName": BUCKET, "vectorBucketArn": BUCKET_ARN, "creationTime": NOW}},
        )
        stubber.add_client_error("list_tags_for_resource", "AccessDeniedException")

        with pytest.raises(ClientError):
            on_event(DELETE_EVENT, None)
