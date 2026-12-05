import { GameVersion, ModApiV1, ModApiV1Schema, ModApiv2Schema, ModVersionsApiv2Schema, Project, Status, User, Version, VersionGameVersion } from "../../../../shared/Database.ts";
import { z } from "zod/v4";
import { anyProcedure, router } from "../../../trpc.ts";
import { coerce, compare } from "semver";
import { Op, WhereOptions } from "sequelize";
import { addCacheHeaders, asyncFilter } from "../../../../shared/Tools.ts";
import { QueryCache } from "../../../../shared/Cache.ts";

export const getModsV1Router = router({
    getVersions: anyProcedure()
        .meta({
            openapi: {
                method: 'GET',
                path: '/versions.json',
                tags: ['Mods'],
                deprecated: true,
            }
        })
        .input(z.void())
        .output(z.array(z.string()))
        .query(async ({ input, ctx }) => {
            let versions = await GameVersion.findAll({
                where: {
                    gameName: 'beatsaber',
                },
                attributes: ['version']
            }).then(gvs => gvs.map(gv => gv.version));

            versions.sort((a, b) => {
                let verA = coerce(a, { loose: true });
                let verB = coerce(b, { loose: true });
                if (verA && verB) {
                    return verB.compare(verA); // this is reversed so that the latest version is first in the array
                } else {
                    return b.localeCompare(a);
                }
            });

            addCacheHeaders(ctx, { checkUser: false });

            return versions;
        }),
    getAliases: anyProcedure()
        .meta({
            openapi: {
                method: 'GET',
                path: '/aliases.json',
                tags: ['Mods'],
                deprecated: true,
            }
        })
        .input(z.void())
        .output(z.record(z.string(), z.array(z.string())))
        .query(async ({ input, ctx }) => {
            let aliases: any = {};
            let versions = await GameVersion.findAll({
                where: {
                    gameName: 'beatsaber',
                },
                attributes: ['version']
            }).then(gvs => gvs.map(gv => gv.version));
            for (let version of versions) {
                aliases[version] = [];
            }
            addCacheHeaders(ctx, { checkUser: false });
            return aliases;
        }),
    getMods: anyProcedure()
        .meta({
            openapi: {
                method: 'GET',
                path: '/v1/mod',
                tags: ['Mods'],
                deprecated: true,
            }
        })
        .input(z.object({
            gameVersion: z.string().optional(),
            status: z.string().optional()
        }))
        .output(z.array(ModApiV1Schema))
        .query(async ({ input, ctx }) => {
            let showUnverified = input.status !== `approved`

            const cache = QueryCache.modV1Cache.get(JSON.stringify(input));
            if (cache) {
                addCacheHeaders(ctx, { checkUser: false });
                return cache;
            }

            let allowedGameVersions = await GameVersion.findAll({
                where: {
                    gameName: `beatsaber`,
                    ...(input.gameVersion ? { version: input.gameVersion } : {}),
                },
                attributes: [`id`],
            }).then(versions => versions.map(v => v.id));

            let allowedIds = await VersionGameVersion.findAll({
                where: {
                    gameVersionId: allowedGameVersions,
                },
                attributes: [`versionId`],
            }).then(versions => versions.map(v => v.versionId));

            let versions = await Version.findAll({
                where: {
                    status: showUnverified ? [Status.Verified, Status.Unverified, Status.Queue, Status.Testing] : [Status.Verified],
                    id: { [Op.in]: allowedIds },
                },
                include: [Project, User, GameVersion],
            });

            let output = await Promise.all(versions.sort((a, b) => compare(b.semver, a.semver)) // sort versions in descending order
                .filter((v, i, arr) => arr.findIndex(other => other.projectId === v.projectId) === i) // filter to unique projects
            );

            output = await asyncFilter(output, async v => await v.canView(ctx.user));  // filter to versions the user can view

            let apiOutput: Promise<ModApiV1>[] = [];
            for (let ver of output) {
                let project = await ver.project as Project;
                apiOutput.push(ver.toApiV1(project, ver.supportedGameVersions[0], true));
            }
            let finalOutput = await Promise.allSettled(apiOutput).then(results => {
                let fulfilledResults = results.filter(r => r.status === 'fulfilled') as PromiseFulfilledResult<ModApiV1>[];
                return fulfilledResults.map(r => r.value);
            });
            QueryCache.modV1Cache.set(JSON.stringify(input), finalOutput);
            addCacheHeaders(ctx, { checkUser: false });
            return finalOutput;
        })
})