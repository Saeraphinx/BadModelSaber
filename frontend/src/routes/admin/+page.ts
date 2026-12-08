import { UserPermissions } from "#lib/scripts/from_backend/DBExtras.ts";
import { checkRoles } from "#lib/scripts/utils/checkRoles.ts";
import { error } from "@sveltejs/kit";
import type { PageLoad } from "./$types.js";

//export const ssr = false;
export const load: PageLoad = async ({ parent }) => {
  let parentData = await parent();
  if (!parentData.user) {
    return error(401, "You must be logged in to view this page", { redirectToHome: true });
  }

  if (
    !checkRoles(
      parentData.user,
      {
        hasOneOf: [
          UserPermissions.Advanced_Admin_Tasks,
          UserPermissions.Administrative_Tasks,
          UserPermissions.Mods_Approval,
          UserPermissions.Game_Create,
          UserPermissions.Game_Edit,
          UserPermissions.Game_EditVersions,
          UserPermissions.Game_ViewExtras,
          //UserPermissions.Users_Ban, //not needed atm
          UserPermissions.Users_EditAllRoles
        ]
      },
      `any`
    )
  ) {
    return error(403, "You do not have permission to view this page", {  });
  }

  return {
    pageMetadata: {
      title: "Admin Panel"
    },
    user: parentData.user
  };
};
