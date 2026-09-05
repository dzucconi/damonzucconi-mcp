import assert from "node:assert/strict";
import { test } from "node:test";
import { McpServer } from "@modelcontextprotocol/server";
import { PrepareUploadsDocument } from "../src/generated/graphql";
import { GraphQLClient, GraphQLErrorResponse } from "../src/graphql";
import { createServer } from "../src/server";
import { PREPARE_UPLOADS_DESCRIPTION, prepareUploads, registerUploadTools } from "../src/tools/uploads";
import { env, preparedUpload, registeredTools } from "./helpers";

const uploads = [{ file_key: "large file.png", file_type: "image/png" }];

test("prepareUploads maps inputs and returns API fields without altering signed URLs", async () => {
  let seenDocument: unknown;
  let seenVariables: unknown;
  const gql = {
    authenticatedQuery: async (document: unknown, variables: unknown) => {
      seenDocument = document;
      seenVariables = variables;
      return { prepare_uploads: [preparedUpload] };
    },
  } as unknown as GraphQLClient;

  const result = await prepareUploads(gql, uploads);

  assert.equal(seenDocument, PrepareUploadsDocument);
  assert.deepEqual(seenVariables, { uploads });
  assert.deepEqual(result, [preparedUpload]);
  assert.equal(result[0]?.upload_url, preparedUpload.upload_url);
  assert.equal(result[0]?.public_url, preparedUpload.public_url);
  assert.equal(result[0]?.method, "PUT");
  assert.deepEqual(result[0]?.headers, preparedUpload.headers);
  assert.equal(result[0]?.expires_at, preparedUpload.expires_at);
});

test("prepare_uploads surfaces API failures through runTool", async () => {
  const gql = {
    authenticatedQuery: async () => {
      throw new GraphQLErrorResponse([{ message: "S3 signing failed", extensions: { code: "INTERNAL_SERVER_ERROR" } }]);
    },
  } as unknown as GraphQLClient;

  const server = new McpServer({ name: "test", version: "1.0.0" });
  registerUploadTools(server, gql);
  const result = await registeredTools(server).prepare_uploads!.handler({ uploads }, {});

  assert.equal(result.isError, true);
  assert.equal(result.content[0]?.text, "S3 signing failed");
});

test("createServer registers prepare_uploads with the documented workflow", () => {
  const tools = registeredTools(createServer(env));
  const tool = tools.prepare_uploads;

  assert.ok(tool);
  assert.equal(tool.description, PREPARE_UPLOADS_DESCRIPTION);
  assert.match(tool.description ?? "", /unique object key/i);
  assert.match(tool.description ?? "", /Call this tool with file_key and file_type/i);
  assert.match(tool.description ?? "", /actual bytes directly to upload_url/i);
  assert.match(tool.description ?? "", /add_exhibition_entity/i);
  assert.match(tool.description ?? "", /upload_url is temporary/i);
  assert.match(tool.description ?? "", /does not upload or attach/i);
});
