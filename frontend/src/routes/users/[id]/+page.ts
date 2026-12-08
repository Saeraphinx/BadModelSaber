import { type UserApiV3 } from "#lib/scripts/from_backend/DBExtras.ts";
import { error, redirect } from "@sveltejs/kit";
import type { PageLoad } from "./$types";
import { handleTrpcError } from "#lib/scripts/utils/api.ts";
import { m } from "#lib/paraglide/messages.js";

//export const ssr = false;
export const load = (async ({ fetch, params, parent }) => {
  const parentData = await parent();
  const { user, trpc } = parentData;
  let userData: UserApiV3;
  if (params.id === "me") {
    //console.log('User from parent:', user);
    //console.log('Full parent data:', parentData);
    if (!user) {
      error(403, "Not logged in", { subtitle: m[`errorPage.profileLoginRequired`]() });
    }
    userData = user;
    throw redirect(307, `/users/${user.id}`);
  } else {
    let id = parseInt(params.id, 10);
    userData = await trpc.v3.user.getUserById
      .query({ id: id })
      .then((res) => {
        return res;
      })
      .catch(handleTrpcError());
  }

  let { assets, mods } = await Promise.allSettled([trpc.v3.user.getAssetsByUserId.query({ id: userData.id }).catch(handleTrpcError()), trpc.v3.user.getModsByUserId.query({ id: userData.id }).catch(handleTrpcError())]).then(([assets, mods]) => {
    return {
      assets: assets.status === "fulfilled" ? assets.value : { assets: [] },
      mods: mods.status === "fulfilled" ? mods.value : []
    };
  });

  return {
    pageMetadata: {
      title: `${userData.displayName || `Error`}`,
      description: userData.bio
    },
    pageData: { user: userData, assets: assets.assets || [], mods: mods || [] }
  };
}) satisfies PageLoad;
