<script lang="ts">
  import DependencySelector from "#lib/components/forms/ProjectSelector.svelte";
  import GameVersionSelector from "#lib/components/forms/GameVersionSelector.svelte";
  import { m } from "#lib/paraglide/messages.js";
  import { AIUsageType, Status, type GameVersionApiV3, type GameVersionApiV3_full } from "#lib/scripts/from_backend/DBExtras.js";
  import { getManifestFromFile, getManifestFromZip, type Manifest } from "#lib/scripts/from_backend/modParser.js";
  import { manifestAllDependenciesExist, manifestGameVersionIsLowestSupportedVersion } from "#lib/scripts/utils/checkManifest.js";
  import { Button } from "#shadcn/components/ui/button/index.js";
  import * as Command from "#shadcn/components/ui/command/index.js";
  import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "#shadcn/components/ui/dialog/index.js";
  import Input from "#shadcn/components/ui/input/input.svelte";
  import Label from "#shadcn/components/ui/label/label.svelte";
  import * as Select from "#shadcn/components/ui/select/index.js";
  import { Spinner } from "#shadcn/components/ui/spinner/index.js";
  import { CheckIcon, TriangleAlertIcon } from "@lucide/svelte";
  import JSZip from "jszip";
  import { parse, validRange } from "semver";
  import { onMount } from "svelte";
  import { toast } from "svelte-sonner";
  import { handleTrpcErrorWithToast, handleTrpcSuccessWithToast, parseErrorMessage } from "#lib/scripts/utils/api.js";
  import { goto } from "$app/navigation";
  import { getStatusString } from "../../../../lib/scripts/utils/stylizer.js";

  const { data: _internal } = $props();
  const {
    trpc,
    pageData: {
      pnv: { project, versions },
      gav: { game, gameVersions: _gv }
    }
  } = $derived(_internal);
  // svelte-ignore state_referenced_locally
  const gameVersions = _gv as GameVersionApiV3_full[];

  let semverString = $state("");
  let platform = $state("universal");
  let aiUsageType: AIUsageType | undefined = $state();
  let supportedGameVersionIds = $state<number[]>([]);
  let webDependencies = $state<{ pId: number; pName: string; pNameId: string; sv: string }[]>([]);
  let files: FileList | undefined = $state();

  let openDepCloneDialog = $state(false);
  let versionIdToCloneFrom = $state(-1);

  let manifest: Manifest | null = $state(null);
  let manifestIssues: { str: string; issueType: `warn` | `error`; majorIssue: boolean }[] = $derived.by(() => {
    if (gameVersions === null) return [];
    if (!manifest) return [{ issueType: `error`, str: m[`mods.manifestChecks.couldNotReadManifest`](), majorIssue: false }];

    let issues: { str: string; issueType: `warn` | `error`; majorIssue: boolean }[] = [];
    if (
      !manifestGameVersionIsLowestSupportedVersion(
        manifest,
        gameVersions.filter((gv) => supportedGameVersionIds.includes(gv.id))
      )
    ) {
      issues.push({
        issueType: `error`,
        str: m[`mods.manifestChecks.manifestGameVersionIsntLowest`]({ manifestGameVersion: manifest.gameVersion }),
        majorIssue: true
      });
    }
    if (manifest.name !== project.name) {
      issues.push({ issueType: `warn`, str: m[`mods.manifestChecks.manifestProjectNameMismatch`]({ manifestName: manifest.name, expectedName: project.name }), majorIssue: false });
    }
    if (manifest.id !== project.nameId) {
      issues.push({ issueType: `error`, str: m[`mods.manifestChecks.manifestProjectIdMismatch`]({ manifestId: manifest.id ?? ``, expectedManifestId: project.nameId }), majorIssue: false });
    }
    if (manifest.version !== semverString) {
      issues.push({ issueType: `error`, str: m[`mods.manifestChecks.manifestSemVerDoesntMatch`]({ manifestSemVer: manifest.version, expectedSemVer: semverString }), majorIssue: false });
    }
    //console.log(webDependencies);
    let depIssues = manifestAllDependenciesExist(manifest, webDependencies);
    if (depIssues.length > 0) {
      issues.push(
        ...depIssues.map((issue) => {
          return { str: issue, issueType: `error` as `error`, majorIssue: false };
        })
      );
    }

    return issues;
  });
  let submissionIssues: { str: string; issueType: `warn` | `error` }[] = $derived.by(() => {
    let issues: { str: string; issueType: `warn` | `error` }[] = [];
    // if an id is present twice then flag it
    let seenIds = new Set<number>();
    for (let dep of webDependencies) {
      if (seenIds.has(dep.pId)) {
        issues.push({ issueType: `warn`, str: m[`mods.manifestChecks.duplicateDependency`]({ depName: dep.pName }) });
      } else {
        seenIds.add(dep.pId);
      }
    }
    return issues;
  });

  function saveDataToLocalStorage() {
    localStorage.setItem(`createVersionData-${project.id}`, JSON.stringify({ semverString, platform, supportedGameVersionIds, webDependencies }));
  }
  onMount(() => {
    let savedData = localStorage.getItem(`createVersionData-${project.id}`);
    if (savedData) {
      try {
        let { semverString: savedSemverString, platform: savedPlatform, supportedGameVersionIds: savedSupportedGameVersionIds, webDependencies: savedWebDependencies } = JSON.parse(savedData);
        semverString = savedSemverString || "";
        platform = savedPlatform || "universal";
        supportedGameVersionIds = savedSupportedGameVersionIds || [];
        webDependencies = savedWebDependencies || [];
      } catch (e) {
        console.error("Failed to parse saved data from local storage:", e);
      }
    }
  });
  $effect(() => {
    semverString;
    platform;
    supportedGameVersionIds;
    webDependencies;
    saveDataToLocalStorage();
  });

  async function loadManifest() {
    if (!files || files.length === 0) return null;
    let file = files[0];
    if (file.name.endsWith(`.zip`)) {
      manifest = await getManifestFromZip(file);
    } else {
      manifest = await getManifestFromFile(file);
    }
    if (!manifest) {
      console.error("Failed to read manifest from file");
      toast.error(m[`mods.manifestChecks.couldNotReadManifest`]());
    }
  }

  async function submit() {
    let file = files && files.length > 0 ? files[0] : null;
    if (!file) {
      toast.error(m[`toasts.error.validation.title`](), { description: m[`toasts.error.validation.invalidFile`]() });
      return;
    }

    if (file.name.endsWith(`.dll`)) {
      // put the dll in a new zip file under a folder called "Plugins"
      let zip = new JSZip();
      zip.file(`Plugins/${file.name}`, file);
      let zippedFile = await zip.generateAsync({ type: "blob" });
      file = new File([zippedFile], file.name.replace(`.dll`, `.zip`), { type: "application/zip" });
    }

    let formData = new FormData();
    formData.append("id", project.id.toString());
    formData.append(
      "data",
      JSON.stringify({
        semver: semverString,
        platform,
        supportedGameVersionIds: supportedGameVersionIds,
        aiUsageType: aiUsageType,
        dependencies: webDependencies.map((d) => {
          return { pId: d.pId, sv: d.sv };
        })
      })
    );
    formData.append("modZip", file);
    formData.append("immediateSubmit", `on`); // omit to not submit immediately, include to submit immediately
    await trpc.v3.upload.versionUpload
      .mutate(formData)
      .then(
        handleTrpcSuccessWithToast(m[`toasts.submit.success`](), false, (newVersion) => {
          localStorage.removeItem(`createVersionData-${project.id}`);
          goto(`/mods/${project.id}`);
        })
      )
      .catch(handleTrpcErrorWithToast(m[`toasts.submit.error`]()));
  }

  // @ts-ignore sometimes typescript forgets its not real
  let allowManifestImport = $derived(manifest && manifest.dependsOn && Object.keys(manifest.dependsOn).length > 0);
  async function importDepsFromManifest() {
    if (!allowManifestImport) return;
    // @ts-ignore oh my god i literally check for this right above you
    trpc.internal.getThings.searchProjectsByNameId
      .query({ nameIds: Object.keys(manifest?.dependsOn ?? []), gameName: project.gameName })
      .then((res) => {
        webDependencies = [];
        res.forEach((project) => {
          console.log(`Found id ${project.id} for project nameId ${project.nameId}`);
          let manifestDepVersion = manifest?.dependsOn ? manifest.dependsOn[project.nameId] : null;
          webDependencies.push({ pId: project.id, pName: project.name, pNameId: project.nameId, sv: manifestDepVersion });
        });
      })
      .catch(handleTrpcErrorWithToast());
  }
  async function importAllFromManifest() {
    if (!allowManifestImport) return;
    importDepsFromManifest();
    semverString = manifest?.version || "";
    let manGv = gameVersions.find((gv) => gv.version === manifest?.gameVersion);
    supportedGameVersionIds = manGv ? [manGv.id] : [];
    platform = `universal`;
  }
</script>

<div class="flex w-full flex-col p-4 text-center">
  <h1 class="mb-4 text-2xl font-bold">{m[`mods.createVersion.title`]({ projectName: project.name })}</h1>
  <p class="mb-4 text-base">{m[`mods.createVersion.subtitle`]({ projectName: project.name })}</p>
</div>

<div class="flex flex-row flex-wrap justify-center gap-4 p-4">
  <div class="flex w-full max-w-md flex-col">
    <!-- left side -->
    <div class="flex w-full max-w-md flex-col justify-center gap-2 rounded-lg bg-card p-4 shadow-md">
      <span>
        <Label class="p-1 pb-2" for="semver">{m[`common.dataTable.semver`]()}</Label>
        <Input bind:value={semverString} aria-invalid={!parse(semverString)} id="semver" />
        <p class="mt-2 pl-1 text-sm text-muted-foreground">{m[`mods.createVersion.semverShouldMatchManifest`]()}</p>
      </span>
      <span>
        <Label class="p-1 pb-2" for="platform">{m[`common.dataTable.platform`]()}</Label>
        <Select.Root type="single" bind:value={platform}>
          <Select.Trigger class="w-full capitalize">
            {#if platform === ""}
              {m[`common.dataTable.platform`]()}
            {:else}
              {platform}
            {/if}
          </Select.Trigger>
          <Select.Content class="w-full">
            {#each game.platforms as p}
              <Select.Item class="capitalize" value={p}>
                {p}
              </Select.Item>
            {/each}
          </Select.Content>
        </Select.Root>
      </span>
      <span>
        <Label class="p-1 pb-2" for="aiUsage">{m[`mods.aiUsage`]()}</Label>
        <Select.Root type="single" bind:value={aiUsageType}>
          <Select.Trigger class="w-full capitalize" aria-invalid={!aiUsageType}>
            {#if !aiUsageType}
              {m[`mods.aiUsage`]()}
            {:else}
              {aiUsageType}
            {/if}
          </Select.Trigger>
          <Select.Content class="w-full">
            <Select.Item class="capitalize" value="none">
              {m[`enums.aiUsage.none`]()}
            </Select.Item>
            <Select.Item class="capitalize" value="assisted">
              {m[`enums.aiUsage.assisted`]()}
            </Select.Item>
            <Select.Item class="capitalize" value="vibecoded">
              {m[`enums.aiUsage.vibecoded`]()}
            </Select.Item>
          </Select.Content>
        </Select.Root>
        <p class="mt-2 pl-1 text-sm text-muted-foreground">{aiUsageType ? m[`mods.aiUsageDescription.${aiUsageType}`]() : ""}</p>
      </span>
      <span>
        <Label class="p-1 pb-2" for="supportedGameVersions">{m[`common.dataTable.supportedGameVersions`]()}</Label>
        <GameVersionSelector bind:selectedGameVersionIds={supportedGameVersionIds} {gameVersions} />
        {#if supportedGameVersionIds.length > 0 && supportedGameVersionIds.every((id) => gameVersions.find((v) => v.id === id)?.isDeprecated)}
          <div class="flex flex-col gap-1 rounded-md bg-orange-800/20 px-4 p-2 mt-2">
            <div class="flex flex-row items-center gap-2">
              <TriangleAlertIcon class="mx-1 h-12 w-16 text-amber-500" />
              <span class="text-base/tight text-amber-500">{m[`mods.createVersion.deprecatedVersionUploadWarning`]()}</span>
            </div>
            <span class="text-xs text-orange-300">{m[`mods.createVersion.deprecatedVersionUploadWarningDescription`]()}</span>
          </div>
        {/if}
      </span>
    </div>
    <!-- dependencies -->
    <div class="mt-4 flex w-full max-w-md flex-col justify-center gap-2 rounded-lg bg-card p-4 shadow-md">
      <Label class="p-1 pb-2" for="dependencies">{m[`common.dataTable.dependencies`]()}</Label>
      <div id="dependencies" class="col-gap-1 grid grid-cols-[2fr_1fr_0.4fr] items-center gap-2">
        {#each webDependencies as dep, i}
          <DependencySelector gameName={project.gameName} bind:selectedProjectId={webDependencies[i].pId} bind:selectedProjectName={webDependencies[i].pName} bind:selectedProjectNameId={webDependencies[i].pNameId} />
          <Input bind:value={webDependencies[i].sv} placeholder={`SemVer`} aria-invalid={validRange(dep.sv, false) ? false : true} />
          <Button variant="destructive" onclick={() => (webDependencies = webDependencies.filter((_, _i) => _i !== i))}>
            {m[`dialogs.remove`]()}
          </Button>
        {/each}
      </div>
      <Button variant="outline" class="mt-2" onclick={() => (webDependencies = [...webDependencies, { pId: -1, pName: ``, pNameId: ``, sv: "" }])}>
        {m[`mods.createVersion.addDependency`]()}
      </Button>
      <Button variant="ghost" class="w-full" onclick={() => (openDepCloneDialog = true)}>{m[`mods.createVersion.importFromOtherVersion`]()}</Button>
      <Button variant="ghost" class="w-full" onclick={importDepsFromManifest} disabled={!allowManifestImport}>{m[`mods.createVersion.importDepsFromManifest`]()}</Button>
      <Button variant="ghost" class="w-full" onclick={importAllFromManifest} disabled={!allowManifestImport}>{m[`mods.createVersion.importAllFromManifest`]()}</Button>
    </div>
  </div>
  <div class="flex w-full max-w-md flex-col">
    <!-- right side -->
    <div class="flex w-full max-w-md flex-col justify-center rounded-lg bg-card p-4 shadow-md">
      <span>
        <Label class="p-1 pb-2" for="zip">{m[`common.version`]()}</Label>
        <Input bind:files class="" type="file" id="zip" accept=".zip,.dll" />
      </span>
      {#if files && files[0] && files[0].name.endsWith(`.dll`)}
        <p class="mt-2 pl-1 text-sm text-muted-foreground">{m[`mods.createVersion.packingFileIntoZip`]()}</p>
      {/if}
    </div>
    <div class="mt-4 flex w-full max-w-md flex-col justify-center rounded-lg bg-card p-4 shadow-md">
      <div class="flex flex-col gap-2">
        <h2 class="text-lg font-bold">{m[`mods.manifestChecks.manifestData`]()}</h2>
        {#if manifest}
          <ol class="max-h-64 w-full list-decimal overflow-auto rounded-2xl bg-muted p-2 font-mono text-sm whitespace-pre" aria-hidden="true">
            {#each JSON.stringify(manifest, null, 2).split(`\n`) as line}
              <li>{line}</li>
            {/each}
          </ol>
          {#if manifestIssues.length > 0}
            <div class="flex flex-col gap-2">
              <ul class="list-outside list-disc text-sm">
                {#each manifestIssues as issue}
                  {#if issue.issueType === `error`}
                    <li class="text-red-500">{issue.str}</li>
                  {:else if issue.issueType === `warn`}
                    <li class="text-yellow-500">{issue.str}</li>
                  {/if}
                {/each}
              </ul>
            </div>
          {:else}
            <p class="text-sm text-green-500">{m[`mods.manifestChecks.noIssuesFound`]()}</p>
          {/if}
        {:else}
          <Button class="w-full" variant="outline" onclick={loadManifest} disabled={!files || files.length === 0}>{m[`mods.manifestChecks.loadManifest`]()}</Button>
        {/if}
      </div>
    </div>
    <div class="mt-4 flex w-full max-w-md flex-col justify-center rounded-lg bg-card p-4 shadow-md">
      <Button
        class="w-full"
        disabled={semverString.length === 0 ||
          !parse(semverString) ||
          platform.length === 0 ||
          supportedGameVersionIds.length === 0 ||
          webDependencies.some((d) => d.pId === -1 || d.sv.length === 0 || !validRange(d.sv, false)) ||
          !files ||
          files.length === 0 ||
          files.length > 1 ||
          manifestIssues.some((i) => i.majorIssue) ||
          submissionIssues.length > 0 ||
          !aiUsageType
        }
        onclick={submit}>{m[`dialogs.submit`]()}</Button
      >
      {#if submissionIssues.length > 0}
        <div class="flex flex-col gap-2">
          <ul class="mt-2 list-outside list-disc text-sm">
            {#each submissionIssues as issue}
              {#if issue.issueType === `error`}
                <li class="text-red-500">{issue.str}</li>
              {:else if issue.issueType === `warn`}
                <li class="text-yellow-500">{issue.str}</li>
              {/if}
            {/each}
          </ul>
        </div>
      {/if}
    </div>
  </div>
</div>

<Dialog bind:open={openDepCloneDialog}>
  <DialogContent class="sm:max-w-[425px]">
    <DialogHeader>
      <DialogTitle>{m[`mods.createVersion.importFromOtherVersionDialogTitle`]({ projectName: project.name })}</DialogTitle>
      <DialogDescription>{m[`mods.createVersion.importFromOtherVersionDialogDescription`]({ projectName: project.name })}</DialogDescription>
    </DialogHeader>
    <div class="flex flex-row gap-4">
      <Command.Root>
        <Command.Input placeholder={m[`mods.createVersion.searchVersion`]()} />
        <Command.List>
          <Command.Empty>{m[`mods.noVersionsFound`]()}</Command.Empty>
          {#if versions.length !== 0}
            {#each Object.values(Status).filter((s) => {
              return versions.some((v) => v.status === s);
            }) as status}
              <Command.Group heading={getStatusString(status)}>
                {#each versions.filter((v) => v.status === status) as version}
                  <Command.Item
                    value={version.id.toString()}
                    onSelect={() => {
                      versionIdToCloneFrom = version.id;
                    }}
                  >
                    {version.semver}
                    {#if versionIdToCloneFrom == version.id}
                      <CheckIcon />
                    {/if}
                  </Command.Item>
                {/each}
              </Command.Group>
            {/each}
          {/if}
        </Command.List>
      </Command.Root>
    </div>
    <DialogFooter>
      <Button variant="outline" onclick={() => (openDepCloneDialog = false)}>{m[`dialogs.cancel`]()}</Button>
      <Button
        onclick={() => {
          if (versionIdToCloneFrom === -1) return;
          let versionToCloneFrom = versions.find((v) => v.id === versionIdToCloneFrom);
          if (!versionToCloneFrom) return;
          trpc.internal.getThings.getBulkProjects
            .query({ projectIds: versionToCloneFrom.dependencies.map((d) => d.pId) })
            .then((res) => {
              webDependencies = versionToCloneFrom.dependencies.map((d) => {
                let project = res.find((p) => p.id === d.pId);
                return { pId: d.pId, pName: project ? project.name : `Project ${d.pId}`, pNameId: project ? project.nameId : `p${d.pId}`, sv: d.sv };
              });
              openDepCloneDialog = false;
            })
            .catch(handleTrpcErrorWithToast());
        }}
      >
        {m[`dialogs.submit`]()}</Button
      >
    </DialogFooter>
  </DialogContent>
</Dialog>

<style>
  li {
    margin-left: 3em;
    font-family: var(--font-mono);
  }
  li::marker {
    color: var(--muted-foreground);
    margin: 0 0.5em 0 0;
  }
</style>
