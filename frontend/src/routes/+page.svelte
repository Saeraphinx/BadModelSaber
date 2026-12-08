<script lang="ts">
  import AssetCard from "#lib/components/assets/AssetCard.svelte";
  import { UserPermissions, type AssetApiV3, type ProjectApiV3 } from "#lib/scripts/from_backend/DBExtras.js";
  import { trpc } from "#lib/scripts/utils/api.ts";
  import { Button } from "#shadcn/components/ui/button";
  import * as Carousel from "#shadcn/components/ui/carousel";
  import { Skeleton } from "#shadcn/components/ui/skeleton";
  import { onMount } from "svelte";
  import AutoScroll from "embla-carousel-auto-scroll";
  import { ExternalLinkIcon } from "@lucide/svelte";
  import Separator from "#shadcn/components/ui/separator/separator.svelte";
  import { m } from "#lib/paraglide/messages.js";
  import ModIconCard from "../lib/components/mods/ModIconCard.svelte";

  const { data: _internal } = $props();
  const { user, fetch } = $derived(_internal);

  let subtitle: string = $state(m[`homepage.subtitle`]());
  let recentlyUploadedVerified: (AssetApiV3 | ProjectApiV3)[] = $state([]);
  onMount(async () => {
    trpc.internal.getThings.getFrontPageIcons.query().then((data) => {
      recentlyUploadedVerified = data;
    });

    const roll = Math.floor(Math.random() * 10);
    const date = new Date();
    console.log(`Rolled ${roll}`);
    if (date.getMonth() === 6 && date.getDate() === 27) {
      subtitle = "wysi";
    } else if (date.getMonth() === 4 && date.getDate() === 1) {
      let yearsSince2018 = date.getFullYear() - 2018;
      subtitle = m[`homepage.birthday`]({ years: yearsSince2018 });
    } else if (user && (user.permissions.sitewide.includes(UserPermissions.Secret_Features) || roll < 2)) {
      fetch("https://cdn.saeraphinx.dev/splashtext")
        .then((res) => res.text())
        .then((text) => {
          subtitle = text.split("\n")[Math.floor(Math.random() * text.split("\n").length)];
        });
    }
  });
</script>

<div class="flex h-screen-nav min-h-[300px] flex-col items-center justify-center-safe align-middle">
  <img src="/modelsaber-logo-web.svg" alt="ModelSaber Logo" class="h-24 w-24" />
  <h1 class="text-4xl font-bold">{m[`homepage.title`]()}</h1>
  <p class="text-center text-lg text-gray-500">{subtitle}</p>
  <div class="mt-2 flex flex-row flex-wrap justify-center gap-2">
    <Button href="/mods">{m[`homepage.buttons.browseMods`]()}</Button>
    <Button variant="outline" href="/assets">{m[`homepage.buttons.browseAssets`]()}</Button>
    <Button variant="outline" href="https://bsmg.wiki">{m[`homepage.buttons.wiki`]()} <ExternalLinkIcon /></Button>
  </div>
  <Separator class="mx-[25%] my-6" />
  <div class="max-w-screen">
    <Carousel.Root
      class="w-full"
      opts={{ loop: true }}
      plugins={[
        AutoScroll({
          speed: 1,
          stopOnMouseEnter: true,
          stopOnInteraction: false,
          direction: `backward`,
          playOnInit: true,
          active: true,
          startDelay: 0
        })
      ]}
    >
      <Carousel.Content class="">
        {#if recentlyUploadedVerified.length > 0}
          {#each recentlyUploadedVerified as thing (thing.id)}
            <Carousel.Item class="basis-auto pl-4">
              {#if `oldId` in thing}
                <AssetCard asset={thing} size="large" />
              {:else}
                <ModIconCard project={thing} size="large" />
              {/if}
            </Carousel.Item>
          {/each}
        {:else}
          {#each Array(30) as _, index}
            <Carousel.Item class="basis-auto pl-4">
              <Skeleton class="h-64 w-64 rounded-2xl bg-gray-400/20" />
            </Carousel.Item>
          {/each}
        {/if}
      </Carousel.Content>
    </Carousel.Root>
  </div>
</div>
