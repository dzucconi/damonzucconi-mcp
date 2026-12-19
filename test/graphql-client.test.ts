import assert from "node:assert/strict";
import { afterEach, beforeEach, test } from "node:test";
import { ListArtworksDocument, PrepareUploadsDocument } from "../src/generated/graphql";
import { GraphQLClient, GraphQLErrorResponse, resetAuthCache } from "../src/graphql";
import { createServer } from "../src/server";
import { registeredTools, env, futureExpiry, jsonResponse, pastExpiry, preparedUpload, recordedFetch } from "./helpers";

const uploads = [{ file_key: "large file.png", file_type: "image/png" }];
const originalFetch = globalThis.fetch;

beforeEach(() => {
  resetAuthCache();
});

afterEach(() => {
  resetAuthCache();
  globalThis.fetch = originalFetch;
});

test("authenticatedQuery acquires a token on a cold start", async () => {
  const { calls, fetchImpl } = recordedFetch((call) => {
    if (call.body.query.includes("generate_token")) {
      assert.equal(call.authorization, undefined);
      assert.deepEqual(call.body.variables, {
        input: { credentials: { username: "admin", password: "secret" } },
      });
      return jsonResponse({ generate_token: { token: "jwt-cold", expires_at: futureExpiry() } });
    }
    if (call.body.query.includes("prepare_uploads")) {
      assert.equal(call.authorization, "Bearer jwt-cold");
      assert.deepEqual(call.body.variables, { uploads });
      return jsonResponse({ prepare_uploads: [preparedUpload] });
    }
    throw new Error(`unexpected query: ${call.body.query}`);
  });
  globalThis.fetch = fetchImpl;

  const gql = new GraphQLClient(env);
  const result = await gql.authenticatedQuery(PrepareUploadsDocument, { uploads });

  assert.deepEqual(result.prepare_uploads, [preparedUpload]);
  assert.equal(result.prepare_uploads[0]?.upload_url, preparedUpload.upload_url);
  assert.equal(calls.length, 2);
  assert.match(calls[0]!.body.query, /generate_token/);
  assert.match(calls[1]!.body.query, /prepare_uploads/);
});

test("authenticatedQuery logs in again after the cached token expires", async () => {
  let logins = 0;
  const { calls, fetchImpl } = recordedFetch((call) => {
    if (call.body.query.includes("generate_token")) {
      logins += 1;
      const token = logins === 1 ? "jwt-stale" : "jwt-fresh";
      const expires_at = logins === 1 ? pastExpiry() : futureExpiry();
      return jsonResponse({ generate_token: { token, expires_at } });
    }
    if (call.body.query.includes("prepare_uploads")) {
      return jsonResponse({ prepare_uploads: [preparedUpload] });
    }
    throw new Error(`unexpected query: ${call.body.query}`);
  });
  globalThis.fetch = fetchImpl;

  const gql = new GraphQLClient(env);
  await gql.authenticatedQuery(PrepareUploadsDocument, { uploads });
  await gql.authenticatedQuery(PrepareUploadsDocument, { uploads });

  assert.equal(logins, 2);
  assert.equal(calls[1]!.authorization, "Bearer jwt-stale");
  assert.equal(calls[3]!.authorization, "Bearer jwt-fresh");
});

test("authenticatedQuery refreshes and retries after an authentication error", async () => {
  let prepareAttempts = 0;
  let logins = 0;
  const { calls, fetchImpl } = recordedFetch((call) => {
    if (call.body.query.includes("generate_token")) {
      logins += 1;
      return jsonResponse({
        generate_token: { token: `jwt-${logins}`, expires_at: futureExpiry() },
      });
    }
    if (call.body.query.includes("prepare_uploads")) {
      prepareAttempts += 1;
      if (prepareAttempts === 2) {
        return jsonResponse(null, [{ message: "Requires authentication", extensions: { code: "UNAUTHENTICATED" } }]);
      }
      return jsonResponse({ prepare_uploads: [preparedUpload] });
    }
    throw new Error(`unexpected query: ${call.body.query}`);
  });
  globalThis.fetch = fetchImpl;

  const gql = new GraphQLClient(env);
  await gql.authenticatedQuery(PrepareUploadsDocument, { uploads });
  const result = await gql.authenticatedQuery(PrepareUploadsDocument, { uploads });

  assert.deepEqual(result.prepare_uploads, [preparedUpload]);
  assert.equal(logins, 2);
  assert.equal(prepareAttempts, 3);
  const prepareCalls = calls.filter((call) => call.body.query.includes("prepare_uploads"));
  assert.equal(prepareCalls[prepareCalls.length - 1]?.authorization, "Bearer jwt-2");
});

test("query does not acquire a token or retry authentication errors", async () => {
  const { calls, fetchImpl } = recordedFetch((call) => {
    if (call.body.query.includes("generate_token")) {
      throw new Error("public query must not log in");
    }
    return jsonResponse(null, [{ message: "Requires authentication", extensions: { code: "UNAUTHENTICATED" } }]);
  });
  globalThis.fetch = fetchImpl;

  const gql = new GraphQLClient(env);
  await assert.rejects(
    () => gql.query(ListArtworksDocument, { state: undefined, query: undefined }),
    (error: unknown) => {
      assert.ok(error instanceof GraphQLErrorResponse);
      assert.equal(error.unauthenticated, true);
      return true;
    },
  );
  assert.equal(calls.length, 1);
  assert.equal(calls[0]!.authorization, undefined);
  assert.match(calls[0]!.body.query, /artworks/);
});

test("query may reuse a cached token but does not refresh it", async () => {
  const { fetchImpl } = recordedFetch((call) => {
    if (call.body.query.includes("generate_token")) {
      return jsonResponse({ generate_token: { token: "jwt-cached", expires_at: futureExpiry() } });
    }
    if (call.body.query.includes("prepare_uploads")) {
      return jsonResponse({ prepare_uploads: [preparedUpload] });
    }
    if (call.body.query.includes("artworks")) {
      assert.equal(call.authorization, "Bearer jwt-cached");
      return jsonResponse({ artworks: [] });
    }
    throw new Error(`unexpected query: ${call.body.query}`);
  });
  globalThis.fetch = fetchImpl;

  const gql = new GraphQLClient(env);
  await gql.authenticatedQuery(PrepareUploadsDocument, { uploads });
  const artworks = await gql.query(ListArtworksDocument, { state: undefined, query: undefined });
  assert.deepEqual(artworks.artworks, []);
});

for (const name of ["get_artwork", "list_tags", "get_tag"]) {
  test(name + " authenticates on a cold start and retries a rejected token once", async () => {
    let logins = 0;
    const { calls, fetchImpl } = recordedFetch((call) => {
      if (call.body.query.includes("generate_token")) {
        return jsonResponse({ generate_token: { token: "jwt-" + ++logins, expires_at: futureExpiry() } });
      }
      if (logins === 1) {
        return jsonResponse(null, [{ message: "Expired", extensions: { code: "UNAUTHORIZED" } }]);
      }
      return jsonResponse({ artwork: { id: "a" }, tags: [], tag: { id: "t" } });
    });
    globalThis.fetch = fetchImpl;

    const result = await registeredTools(createServer(env))[name]!.handler({ id: "example" }, {});
    assert.ok(!result.isError);
    assert.deepEqual(calls.map((call) => call.authorization), [undefined, "Bearer jwt-1", undefined, "Bearer jwt-2"]);
  });
}
