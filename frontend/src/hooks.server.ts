import type { Handle, HandleFetch, ServerInit } from "@sveltejs/kit/hooks";
import { getTextDirection } from "#lib/paraglide/runtime.js";
import { paraglideMiddleware } from "#lib/paraglide/server.js";
import { m } from "#lib/paraglide/messages.js";
import { PUBLIC_API_URL } from "$app/env/public";
import { LOCAL_API_URL } from "$app/env/private";
import { browser, dev } from "$app/env";
import { redirect } from "@sveltejs/kit";

// // creating a handle to use the paraglide middleware
// const paraglideHandle: Handle = ({ event, resolve }) =>
//   paraglideMiddleware(event.request, ({ request: localizedRequest, locale }) => {
//     event.request = localizedRequest;
//     return resolve(event, {
//       transformPageChunk: ({ html }) => {
//         return html.replace('%lang%', locale);
//       }
//     });
//   });
// export const handle: Handle = paraglideHandle;
let hasWarnedAboutCORS = false;

export const handleFetch: HandleFetch = async ({ request, fetch: svelteFetch, event }) => {
  let modifiedRequest = request;
  let fetchToUse = svelteFetch;

  if (!browser && PUBLIC_API_URL && request.url.startsWith(PUBLIC_API_URL)) {
    // replace url with local version if the request is going to the API, no need to hit the proxy
    let url = new URL(LOCAL_API_URL ? request.url.replace(PUBLIC_API_URL, LOCAL_API_URL || PUBLIC_API_URL) : request.url);

    if (event.url.origin !== url.origin && dev && !hasWarnedAboutCORS) {
      console.warn(`Request to ${url.origin} is going to a different origin than the server (${event.url.origin} vs ${url.origin}). This request will require CORS.`);
      hasWarnedAboutCORS = true;
    }

    const headers = new Headers(request.headers);
    headers.set("user-agent", "BMS-SvelteKit-Server");
    headers.set("origin", event.url.origin);
    modifiedRequest = new Request(url, {
      method: request.method,
      headers,
      body: request.body,
      duplex: "half"
    } as RequestInit);

    //fetchToUse = fetch;
  }

  return fetchToUse(modifiedRequest)
    .then((response) => {
      //console.log(`Fetch request to ${request.url} returned with status ${response.status}`);
      //console.log(event);
      //console.log(modifiedRequest);
      //console.log(response);
      return response;
    })
    .catch((err) => {
      console.error(`Fetch request to ${request.url} failed with error:`, err);

      throw err;
    });
};

// export function checkAssetRedirect(pageType: `Sabers` | `Notes` | `Platforms` | `Avatars`, searchQuery: URLSearchParams): string {
//   let id = searchQuery.get("id");
//   if (id) {
//     return `/assets/${id}`;
//   } else {
//     switch (pageType) {
//       case `Sabers`:
//         return `/assets?type=saber_saber`;
//       case `Notes`:
//         return `/assets?type=note_bloq`;
//       case `Platforms`:
//         return `/assets?type=platform_plat`;
//       case `Avatars`:
//         return `/assets?type=avatar_avatar`;
//       default:
//         return `/assets`;
//     }
//   }
// }

export function checkAssetRedirect(pageType: `Sabers` | `Notes` | `Platforms` | `Avatars`, searchQuery: URLSearchParams): never {
  let id = searchQuery.get("id");
  if (id) {
    throw redirect(307, `/assets/${id}`);
  } else {
    switch (pageType) {
      case `Sabers`:
        throw redirect(307, `/assets?type=saber_saber`);
      case `Notes`:
        throw redirect(307, `/assets?type=note_bloq`);
      case `Platforms`:
        throw redirect(307, `/assets?type=platform_plat`);
      case `Avatars`:
        throw redirect(307, `/assets?type=avatar_avatar`);
      default:
        throw redirect(307, `/assets`);
    }
  }
}

const paraglideHandle: Handle = ({ event, resolve }) =>
  paraglideMiddleware(event.request, ({ request: localizedRequest, locale }) => {
    return resolve(
      { ...event, request: localizedRequest },
      {
        transformPageChunk: ({ html }) => {
          return html.replace('%paraglide.lang%', locale).replace('%paraglide.dir%', getTextDirection(locale)).replace('%bms.loadingSite%', m[`loadingSite`]());
        }
      }
    );
  });

export const handle: Handle = (input) => {
  if (input.event.url.pathname.startsWith("/Sabers")) {
    return checkAssetRedirect(`Sabers`, input.event.url.searchParams);
  }
  if (input.event.url.pathname.startsWith("/Notes")) {
    return checkAssetRedirect(`Notes`, input.event.url.searchParams);
  }
  if (input.event.url.pathname.startsWith("/Platforms")) {
    return checkAssetRedirect(`Platforms`, input.event.url.searchParams);
  }
  if (input.event.url.pathname.startsWith("/Avatars")) {
    return checkAssetRedirect(`Avatars`, input.event.url.searchParams);
  }
  return paraglideHandle(input);
};
