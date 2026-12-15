<div align="center">
<h1>BeatMods Verification Guidelines</h1>
<h3>Last Updated: Dec 15 2026</h3>
</div>

## Guidelines
### 1\. Project Management
Keep names and content clean:
- No harassment or hate speech.  
- No vulgar or offensive language.  
- No overtly sexual, excessively violent imagery, or explicit adult content (18+ only).  
- Don't put "Plugin" or "Mod" in the name of the mod.
- Do not use an AI-generated icon for your mod.

This applies everywhere, including in your mod's metadata. Make sure all of the info someone needs to get your mod up and running is publicly available. If you're using BSIPA, your `manifest.json` must include your mod’s name, description, dependency list, and version.

You are required to declare all your dependencies in your `manifest.json` (if using BSIPA) alongside the submission form. Harmony comes bundled with BSIPA, and therefore should not be listed as a dependency.

### 2\. Versioning
Your project should follow [Semantic Versioning](https://semver.org/) or use a SemVer-adjacent versioning system. Libraries, mods that expose a public API, and mods that get depended on regularly must use SemVer. Once a version is uploaded, it's there for good.   
> [!IMPORTANT]
> Your version number needs to match in all of these places:
> - BeatMods itself  
> - Your assembly metadata (`AssemblyInfo.cs`).  
> - Your mods `manifest.json` (If you're using BSIPA).

### 3\. Zip Contents
Your zip should only contain files in either the `Libs` or `Plugins` folder. Don't bundle files that are written to at runtime as they'll get overwritten whenever someone reinstalls your plugin/library. You should instead create those files at runtime with sensible defaults and error handling.

### 4\. Obfuscation
While obfuscation is heavily frowned upon, it is not strictly disallowed. If you choose to obfuscate your mod, you'll need to check in with Beatmods approval staff. In almost all cases, obfuscated mods will not be verified. 

**Obfuscated mods must go through the full verification process and are not allowed to have a status of unverified.**

### 5\. Quality
In order for a mod to be verified, it must have a decent level of quality. If it doesn't quite get there, it may still be allowed on the platform but marked as unverified.

1. **Your mod needs to work:** If your mod is missing core features or has bugs that stop it from doing what it's supposed to do, it'll be removed. [^1]  
2. **Mods must not throw Unity Exceptions**: Unity exceptions are extremely difficult for regular users to troubleshoot as Unity hides these from users. You can find information on how to check your mod using a debug build over on the [BSMG Wiki, under the modders guide](https://bsmg.wiki/modding/pc/testing.html).
3. **Low Effort Joke/Meme Mods:** Mods that exist purely as a joke are not eligible for verification. Mods that contain jokes, April Fools, or other timed event code that affect every user must be toggleable or able to be hidden within the game. [^2]  
4. **External content:** If your mod talks to any external APIs, it must be over HTTPS/TLS. No exceptions. If your mod downloads non-executable content from somewhere outside the game, that source needs to be one you own, or a well-known public API with a decent security track record. Executable content can only be downloaded from BeatMods.
5. **Asset Bundles:** Mods that loading external asset bundles should only load them by using AssetBundleLoadingTools.
6. **Compatibility:** Your mod needs to play nicely with the base game and every other approved mod on BeatMods, with exceptions to any mods that you've explicitly flagged as conflicting.  
7. **Your code is your responsibility:** AI tools are fine to use, but you need to understand what your code actually does. If someone on the approval team asks why something works a certain way, "I don't know, the AI wrote it" isn't an acceptable answer. See the [AI Policy below](#ai-use-policy-for-beat-saber-mods) for more information.

Mods that are found to have issues after being approved can be either removed or have their status set to unverified.

## AI Use Policy for Beat Saber Mods
Along with the refresh of BeatMods, we are rolling out the following policy regarding Artificial Intelligence (AI) use in mod development for PC and Quest. This applies to all mods shared within the BSMG server and mods submitted to the BeatMods platform.

1. Agentic engineering, or accelerating a human's workflow via AI assistance, is allowed. However, the leniency for AI assistance will decrease based on the complexity and risk factor of your mod.
2. Vibe coding, or the act of creating a mod exclusively through generative AI *without* reviewing and understanding the output, is not allowed.
3. Any use of AI must remain respectful of existing maintained mods, the modding community, and open source best practices.

Mods using AI assistance will be handled on a case by case basis by Staff and reviewers, and all decisions are final. If you have questions about whether your mod is OK under this policy, you can open a ticket in [#contact-us in the BSMG Discord](https://discord.com/channels/441805394323439646/1212977746385575966).


# Further Information
### Mods vs Libraries
There are two types of code on BeatMods: **Plugins** and **Libraries**.

- **Plugins** are loaded by IPA or BSIPA. They run independently, and are what actually do things. They live as a single DLL which is placed in the games Plugins folder.
- **Libraries** are the opposite. They're available for plugins to make use of and do very little or nothing on their own. Libraries are used by Plugins as a dependency, typically living outside the Plugins folder and in the Libs folder. Libraries must be uploaded using a zip file and do not support direct DLL uploads.

**Examples:**
- Projects such as [BeatSaverSharp](https://beatmods.com/mods/101), [FFmpeg](https://beatmods.com/mods/196) and [Heck](https://beatmods.com/mods/338) are all considered Libraries.  
- [ScoreSaber](https://beatmods.com/mods/281) & [BeatLeader](https://beatmods.com/mods/268) are considered Plugins.  


### Status Explanation
| Status | Description |
|--------|-------------|
| Verified | Verified mods have been looked over by the approval team and meet everything in these guidelines. They're safe, compatible with other verified mods, and are supported by the BSMG. |
| Unverified | Mods that are available but haven't been fully reviewed or don't meet all the guidelines. |
| Testing | Testing mods are those that are still in development or are being evaluated for stability and compatibility. They may not yet meet all the guidelines for verification and are pending further review. |
| N
| Queue | Mods in the queue are awaiting review by the BeatMods team. They have been submitted but have not yet been evaluated for compliance with the guidelines. |

**If your mod ends up unverified, it's likely for one of these reasons:**
- It works, but has rough edges or bugs that keep it out of being verified.  
- It has a joke or meme element that can't be turned off, but otherwise is a real mod.  
- It has unmarked compatibility issues with other mods.
- It has been submitted for review but wasn't reviewed because it was for a non-supported version of the game.


[^1]: A score tracker that doesn't save scores, or a mod that causes a full game crash on certain map types are examples of mods that would get removed.

[^2]: For example: a mod that crashes the game on a miss would not be verified under this rule, whereas a mod that has an option, that is disabled by default, to close the game gracefully on a miss could be verified. Mods that randomly crash the game may be removed all together.

<details>
<summary>Changelog</summary>

### Dec 15 2026
- Removed pre-release notices
- Added reference to AI Policy
- Added restriction on AI-generated icons

### Sep 29 2026
- Revamped the guidelines for new service launch.

</details>
