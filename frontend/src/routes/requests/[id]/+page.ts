import { error } from "@sveltejs/kit";
import type { PageLoad } from "./$types";
import { handleTrpcError } from "#lib/scripts/utils/api.ts";
import { m } from "#lib/paraglide/messages.js";

export const load: PageLoad = async ({ params, fetch, parent }) => {
  const { trpc, user } = await parent();
  if (!user) {
    throw error(403, `You must be logged in to view this request.`, {  });
  }
  let id = parseInt(params.id);
  if (isNaN(id)) {
    throw error(400, `Invalid request ID.`, {  });
  }
  let data = await trpc.internal.requests.getRequest
    .query({ id: id })
    .then((res) => {
      return res;
    })
    .catch(handleTrpcError());

  return {
    pageData: data,
    user: user,
    pageMetadata: {
      title: m[`requests.pageTitle`]({ id: params.id })
    }
  };
};
