import { McpServer } from "@modelcontextprotocol/server";
import { z } from "zod";
import { PrepareUploadsDocument } from "../generated/graphql";
import { GraphQLClient, runTool } from "../graphql";
import { uploadRequest } from "../schema";

export const PREPARE_UPLOADS_DESCRIPTION = [
  "Prepare direct S3 uploads. This does not upload bytes or attach anything.",
  "1. Choose a unique object key for each file. Reusing a key replaces the existing object.",
  "2. Call this tool with file_key and file_type (MIME type) for each file.",
  "3. Upload the local file's actual bytes directly to upload_url using the returned method and headers. Do not modify the signed URL.",
  "4. Only after a successful upload, call add_exhibition_entity with public_url and the image width and height.",
  "5. upload_url is temporary. public_url is the stored image URL to persist.",
  "6. Preparation does not upload or attach anything. Do not send file bytes, base64, or local filesystem paths to this server.",
].join(" ");

export async function prepareUploads(
  gql: GraphQLClient,
  uploads: Array<{ file_key: string; file_type: string }>,
) {
  const data = await gql.authenticatedQuery(PrepareUploadsDocument, { uploads });
  return data.prepare_uploads;
}

export function registerUploadTools(server: McpServer, gql: GraphQLClient): void {
  server.registerTool(
    "prepare_uploads",
    {
      title: "Prepare uploads",
      description: PREPARE_UPLOADS_DESCRIPTION,
      inputSchema: z.object({
        uploads: z.array(uploadRequest).min(1).describe("Files to presign. Each needs a unique file_key and a MIME file_type."),
      }),
    },
    async ({ uploads }) => runTool(async () => prepareUploads(gql, uploads)),
  );
}
