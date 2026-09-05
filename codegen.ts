import type { CodegenConfig } from "@graphql-codegen/cli";

const schema =
  process.env.GRAPHQL_SCHEMA ?? process.env.GRAPH_ENDPOINT ?? "https://api.damonzucconi.com/graph";

const config: CodegenConfig = {
  schema,
  documents: ["src/graphql/**/*.graphql"],
  generates: {
    "./schema.graphql": {
      plugins: ["schema-ast"],
    },
    "./src/generated/": {
      preset: "client",
      presetConfig: {
        fragmentMasking: false,
      },
      config: {
        documentMode: "string",
        namingConvention: "keep",
        useTypeImports: true,
        skipTypename: true,
        enumsAsConst: true,
        maybeValue: "T | undefined",
        inputMaybeValue: "T | undefined",
        scalars: {
          ISO8601Date: "string",
          ISO8601DateTime: "string",
          JSON: "Record<string, string>",
          BigInt: "number",
        },
      },
    },
  },
};

export default config;
