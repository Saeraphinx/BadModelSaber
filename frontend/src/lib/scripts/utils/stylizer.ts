import { m } from "../../paraglide/messages";
import { getLocale } from "../../paraglide/runtime";
import { AssetFileFormat, LinkedAssetLinkType, RenderingModes, Status, UserPermissions } from "../from_backend/DBExtras";

// export function capitalizeFirstLetter(str: any): string {
//   if (!str) return ``; // Handle empty strings
//   if (typeof str !== 'string') return ``; // Ensure input is a string
//   return str.charAt(0).toUpperCase() + str.slice(1);
// }

export function getStatusString(status: Status): string {
  if (status === Status.NonDefault_Testing) {
    return m[`enums.status.non-default-testing`]();
  }
  return m[`enums.status.${status}`]();
}

export function getRequestTypeString(requestType: string): string {
  // @ts-expect-error
  return m[`enums.requestTypes.${requestType.replaceAll(`_`, `-`)}`]();
}

export function getStatusAvailableThings(status: Status): string[] {
  switch (status) {
    case Status.Public:
      return [`project`];
    case Status.Private:
    case Status.Removed:
      return [`asset`, `project`, `version`];
    case Status.Verified:
    case Status.Queue:
    case Status.Unverified:
      return [`asset`, `version`];
    case Status.Testing:
    case Status.NonDefault_Testing:
      return [`version`];
  }
}

export function getLinkTypeDetails(linkType: LinkedAssetLinkType) {
  let linkTypes = [
    { value: LinkedAssetLinkType.AltFormat, label: m[`dialogs.linkAsset.linkTypes.altFormat.title`](), description: m[`dialogs.linkAsset.linkTypes.altFormat.description`](), badgeClass: `bg-blue-500/20 border-blue-400 text-blue-200` },
    { value: LinkedAssetLinkType.Alternate, label: m[`dialogs.linkAsset.linkTypes.altDesign.title`](), description: m[`dialogs.linkAsset.linkTypes.altDesign.description`](), badgeClass: `bg-purple-500/20 border-purple-400 text-purple-200` },
    { value: LinkedAssetLinkType.Newer, label: m[`dialogs.linkAsset.linkTypes.newerVersion.title`](), description: m[`dialogs.linkAsset.linkTypes.newerVersion.description`](), badgeClass: `bg-green-500/20 border-green-400 text-green-200` },
    { value: LinkedAssetLinkType.Older, label: m[`dialogs.linkAsset.linkTypes.olderVersion.title`](), description: m[`dialogs.linkAsset.linkTypes.olderVersion.description`](), badgeClass: `bg-red-500/20 border-red-400 text-red-200` }
  ];

  return linkTypes.find((l) => l.value === linkType) ?? { value: linkType, label: "", description: "", badgeClass: "" };
}

export function getRenderingMethodString(method: RenderingModes): string {
  switch (method) {
    case RenderingModes.BIRP_SinglePass:
      return m[`enums.renderingModes.birp-sp`]();
    case RenderingModes.BIRP_SinglePassInstanced:
      return m[`enums.renderingModes.birp-spi`]();
    case RenderingModes.URP_Unity6:
      return m[`enums.renderingModes.urp-u6`]();
    default:
      return m[`enums.renderingModes.unknown`]();
  }
}

export function getRenderingMethodSupportedGV(method: RenderingModes): string {
  switch (method) {
    case RenderingModes.BIRP_SinglePass:
      return `0.13.2 - 1.29.1`;
    case RenderingModes.BIRP_SinglePassInstanced:
      return `1.29.4 - 1.44.1`;
    case RenderingModes.URP_Unity6:
      return `1.44.2+`;
    default:
      return ``;
  }
}

export function sortCategoriesPublic(a: { category: string }, b: { category: string }) {
  // put core, essential, leaderboard in that order, then other & libraries at the bottom
  const topCategories = [`Mod Loader`, `Core`, `Essential`, `Leaderboard`];
  const bottomCategories = [`Other`, `Library`];

  const aCategory = a.category;
  const bCategory = b.category;

  const aTopIndex = topCategories.indexOf(aCategory);
  const bTopIndex = topCategories.indexOf(bCategory);
  if (aTopIndex !== -1 || bTopIndex !== -1) {
    if (aTopIndex === -1) return 1;
    if (bTopIndex === -1) return -1;
    return aTopIndex - bTopIndex;
  }

  const aBottomIndex = bottomCategories.indexOf(aCategory);
  const bBottomIndex = bottomCategories.indexOf(bCategory);
  if (aBottomIndex !== -1 || bBottomIndex !== -1) {
    if (aBottomIndex === -1) return -1;
    if (bBottomIndex === -1) return 1;
    return aBottomIndex - bBottomIndex;
  }

  return aCategory.localeCompare(bCategory);
}
// const order = [`Core`, `Essential`, `Leaderboard`];
// let aIndex = order.indexOf(a.category);
// let bIndex = order.indexOf(b.category);
// if (aIndex === -1) aIndex = Number.POSITIVE_INFINITY;
// if (bIndex === -1) bIndex = Number.POSITIVE_INFINITY;
// if (aIndex !== bIndex) {
//   return aIndex - bIndex;
// } else {
//   return a.category.localeCompare(b.category);
// }

// export function getAssetTypeString(type: AssetFileFormat): string {
//   switch (type) {
//     case AssetFileFormat.Camera2Config_JSON:
//       return ".json (Camera2)";
//     case AssetFileFormat.ChromaEnv_JSON:
//       return ".json (Chroma)";
//     case AssetFileFormat.CountersPlusConfig_JSON:
//       return ".json (Counters+)";
//     case AssetFileFormat.HSVConfig_JSON:
//       return ".json (HSV)";
//     default:
//       return `.${type.split('_')[1]}`;  // Default case for other formats
//   }
// }

export function getAssetTypeData(format: AssetFileFormat): {
  rawString: AssetFileFormat;
  formatString: string;
  typeString: string;
  isPCOnly: boolean;
  translatedType: string;
  combinedString: string;
} {
  let type = format.split("_")[0]; //.replaceAll('-', ' ');
  let translatedType = type;
  try {
    // @ts-expect-error string can't be typed properly this way
    translatedType = m[`enums.assetTypes.${type}`]();
  } catch (e) {
    console.debug(`Translation for asset type ${type} not found current for locale.`);
    translatedType = type;
  }
  let fileFormat = `.${format.split("_")[1].toLowerCase()}`;

  switch (format) {
    case AssetFileFormat.HSVConfig_JSON:
      return {
        rawString: format,
        formatString: fileFormat,
        typeString: type,
        isPCOnly: false,
        translatedType: "HitScoreVisualizer",
        combinedString: `HSV (${fileFormat})`
      };
    default:
      return {
        rawString: format,
        formatString: fileFormat,
        typeString: type,
        isPCOnly: [
          AssetFileFormat.Avatar_Avatar,
          AssetFileFormat.Saber_Saber,
          AssetFileFormat.Platform_Plat,
          AssetFileFormat.Note_Bloq,
          AssetFileFormat.Wall_Pixie,
          AssetFileFormat.HealthBar_Energy,
          AssetFileFormat.Camera2Config_JSON,
          AssetFileFormat.ChromaEnv_DAT
        ].includes(format),
        translatedType: translatedType,
        combinedString: `${translatedType} (${fileFormat})`
      };
  }
}

export function getAssetTypeCategories(): Map<string, ReturnType<typeof getAssetTypeData>[]> {
  let categories: Map<string, ReturnType<typeof getAssetTypeData>[]> = new Map();
  for (let format in AssetFileFormat) {
    let assetTypeData = getAssetTypeData(AssetFileFormat[format as keyof typeof AssetFileFormat]);
    let category = categories.get(assetTypeData.typeString) ?? [];
    category.push(assetTypeData);
    categories.set(assetTypeData.typeString, category);
  }
  let singleFormats: ReturnType<typeof getAssetTypeData>[] = [];
  for (let [key, value] of categories) {
    if (value.length == 1 || key == "sound") {
      // Group single formats and Sound into Other
      categories.delete(key);
      singleFormats.push(...value);
    }
  }

  // file format that goes into config
  let configCategories = [`.json`];
  // Create Other and Config categories & set their position
  categories.set("config", []);
  categories.set("other", []);
  for (let format of singleFormats) {
    if (configCategories.includes(format.formatString)) {
      let category = categories.get("config") ?? [];
      category.push(format);
      categories.set("config", category);
    } else {
      let category = categories.get("other") ?? [];
      category.push(format);
      categories.set("other", category);
    }
  }

  let sabers = categories.get("saber");
  if (sabers) {
    categories.delete("saber");
    sabers.sort((a, b) => (a.isPCOnly ? -1 : 1));
    categories.set(m[`enums.assetTypes.plurals.saber`](), sabers);
  }
  let notes = categories.get("note");
  if (notes) {
    categories.delete("note");
    notes.sort((a, b) => (a.isPCOnly ? -1 : 1));
    categories.set(m[`enums.assetTypes.plurals.note`](), notes);
  }
  let walls = categories.get("wall");
  if (walls) {
    categories.delete("wall");
    walls.sort((a, b) => (a.isPCOnly ? -1 : 1));
    categories.set(m[`enums.assetTypes.plurals.wall`](), walls);
  }
  let configs = categories.get("config");
  if (configs) {
    categories.delete("config");
    configs.sort((a, b) => (a.isPCOnly ? -1 : 1));
    categories.set(m[`enums.assetTypes.plurals.config`](), configs);
  }
  let other = categories.get("other");
  if (other) {
    categories.delete("other");
    categories.set(m[`enums.assetTypes.plurals.other`](), other);
  }

  return categories;
}

export function getRoleData(role: string): {
  bgColor: string;
  badgeBorder: string;
  textColor: string;
  text: string;
  value: UserPermissions | undefined;
  hidden: boolean;
} {
  switch (role) {
    case UserPermissions.C_Admin:
      return {
        bgColor: "bg-red-500",
        badgeBorder: "border-red-500",
        textColor: "text-white",
        text: m[`enums.roles.admin`](),
        value: UserPermissions.C_Admin,
        hidden: false
      };
    case UserPermissions.C_Developer:
      return {
        bgColor: "bg-pink-500",
        badgeBorder: "border-pink-500",
        textColor: "text-white",
        text: m[`enums.roles.developer`](),
        value: UserPermissions.C_Developer,
        hidden: false
      };
    case UserPermissions.C_Moderator:
      return {
        bgColor: "bg-blue-500",
        badgeBorder: "border-blue-500",
        textColor: "text-black",
        text: m[`enums.roles.moderator`](),
        value: UserPermissions.C_Moderator,
        hidden: false
      };
    case UserPermissions.C_BSMG_Staff:
      return {
        bgColor: "bg-[#3b397a]",
        badgeBorder: "border-[#3b397a]",
        textColor: "text-white",
        text: m[`enums.roles.bsmgStaff`](),
        value: UserPermissions.C_BSMG_Staff,
        hidden: false
      };
    case UserPermissions.C_Modder:
      return {
        bgColor: "bg-[#f56b1f]",
        badgeBorder: "border-[#f56b1f]",
        textColor: "text-black",
        text: m[`enums.roles.modder`](),
        value: UserPermissions.C_Modder,
        hidden: false
      };
    case UserPermissions.C_Modeler:
      return {
        bgColor: "bg-[#59d8f0]",
        badgeBorder: "border-[#59d8f0]",
        textColor: "text-black",
        text: m[`enums.roles.3dArtist`](),
        value: UserPermissions.C_Modeler,
        hidden: false
      };
    case UserPermissions.C_System:
      return {
        bgColor: "bg-gray-800",
        badgeBorder: "border-gray-800",
        textColor: "text-white",
        text: m[`enums.roles.system`](),
        value: UserPermissions.C_System,
        hidden: false
      };
    default:
      return {
        bgColor: "bg-gray-500",
        badgeBorder: "border-gray-500",
        textColor: "text-white",
        text: m[`enums.roles.unknown`](),
        value: undefined,
        hidden: true
      }; // Default color for unknown roles
  }
}

export function getRolesCategories(supportedUserPermissions = Object.values(UserPermissions)): Map<string, UserPermissions[]> {
  let categories: Map<string, UserPermissions[]> = new Map();
  for (let role of supportedUserPermissions) {
    let category = role.split("_")[0];
    let arr = categories.get(category) ?? [];
    arr.push(role);
    categories.set(category, arr);
  }
  return categories;
}

export function getRelativeTimeString(date: Date, lang: string = getLocale()): string {
  // Allow dates or times to be passed
  const timeMs = typeof date === "number" ? date : date.getTime();
  const diff = timeMs - Date.now();
  const absDiff = Math.abs(diff);

  const units = [
    { unit: "year", ms: 31536000000 },
    { unit: "month", ms: 2628000000 },
    { unit: "week", ms: 604800000 },
    { unit: "day", ms: 86400000 },
    { unit: "hour", ms: 3600000 },
    { unit: "minute", ms: 60000 },
    { unit: "second", ms: 1000 }
  ];

  // map app locale codes to ones Intl understands
  if (lang === `owo` || lang === `keys`) {
    lang = `en`;
  }

  for (const { unit, ms } of units) {
    if (absDiff >= ms || unit === "second") {
      const value = Math.round(diff / ms);
      try {
        const rtf = new Intl.RelativeTimeFormat(lang, { numeric: "auto", style: "long" });
        return rtf.format(value, unit as Intl.RelativeTimeFormatUnit);
      } catch (e) {
        const rtf = new Intl.RelativeTimeFormat(`en`, { numeric: "auto", style: "long" });
        return rtf.format(value, unit as Intl.RelativeTimeFormatUnit); // Fallback in case of error
      }
    }
  }

  return ""; // Fallback in case no unit is found, though this should not happen
}
