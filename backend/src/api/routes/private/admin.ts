import { Alert, Asset, AssetValidStatusesArray, dbId, DEFAULT_BSMG_MODDERS_USER_ID, DEFAULT_TEST_USER_ID, defaultGamePermissions, defaultSitewidePermissions, Game, GameVersion, Project, ProjectValidStatusesArray, Status, User, UserPermissions, userPermissionsSchema, Version, VersionValidStatusesArray, WebhookLogType } from "../../../shared/Database.ts";
import { Validator } from "../../../shared/Validator.ts";
import z from "zod/v4";
import { dedupeArray, escapeLike, handleCatch, parseErrorMessage } from "../../../shared/Tools.ts";
import { gameProcedure, loggedInAssetProcedure, loggedInGameVersionProcedure, loggedInProcedure, loggedInProjectProcedure, loggedInVersionProcedure, router } from "../../trpc.ts";
import { Logger, LogLevel } from "../../../shared/Logger.ts";
import { TRPCError } from "@trpc/server";
import { EnvConfig } from "../../../shared/EnvConfig.ts";
import { Op } from "sequelize";
import { on } from "events";
import { LogEntry } from "winston";
import * as fs from "fs";
import path from "path";

export const AdminRouter = router({
    user: {
        setRoles: loggedInProcedure([UserPermissions.Users_EditAllRoles])
            .input(z.object({
                userId: dbId,
                permissions: z.object({
                    sitewide: z.array(z.enum(UserPermissions)),
                    perGame: z.record(z.string(), z.array(z.enum(UserPermissions))),
                })
            }))
            .mutation(async ({ input, ctx }) => {
                let targetUser = await User.findByPk(input.userId);
                if (!targetUser) {
                    throw new TRPCError({ code: 'NOT_FOUND', message: `User not found` });
                }

                targetUser.permissions = input.permissions;
                return await targetUser.save().then((u) => {
                    Logger.log(`User ${ctx.user.id} successfully updated roles for user ${targetUser.id}: ${JSON.stringify(targetUser.permissions)}`);
                    return { message: `User roles updated successfully`, user: u };
                }).catch((e) => {
                    Logger.error(`Error saving user roles for user ${targetUser.id}: ${e}`);
                    throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR', message: `Failed to save user roles` });
                });
            }),
        banUser: loggedInProcedure([UserPermissions.Users_Ban, UserPermissions.Users_EditAllRoles])
            .input(z.object({
                userId: z.number(),
                ban: z.boolean(),
            }))
            .mutation(async ({ input, ctx }) => {
                let targetUser = await User.findByPk(input.userId);
                if (!targetUser) {
                    throw new TRPCError({ code: 'NOT_FOUND', message: `User not found` });
                }
                if (targetUser.canUserBeBanned()) {
                    throw new TRPCError({ code: 'FORBIDDEN', message: `Cannot ban this user` });
                }
                if (input.ban) {
                    targetUser.permissions = {
                        sitewide: dedupeArray([...targetUser.permissions.sitewide.filter(r =>
                            r !== UserPermissions.Asset_Create &&
                            r !== UserPermissions.Mods_Create &&
                            r !== UserPermissions.Users_EditSelf &&
                            r !== UserPermissions.Secret_Features
                        ), UserPermissions.C_Banned]),
                        perGame: targetUser.permissions.perGame
                    }
                } else {
                    targetUser.permissions = {
                        sitewide: dedupeArray([...targetUser.permissions.sitewide,
                        UserPermissions.Asset_Create,
                        UserPermissions.Mods_Create,
                        UserPermissions.Users_EditSelf
                        ]),
                        perGame: targetUser.permissions.perGame
                    }
                }

                return await targetUser.save().then(() => {
                    Logger.log(`User ${ctx.userId} ${input.ban ? `banned` : `unbanned`} user ${targetUser.id}`);
                    return { message: `User ${input.ban ? `banned` : `unbanned`}` };
                }).catch(err => {
                    throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR', message: `Error saving user: ${parseErrorMessage(err)}` });
                });
            }),
        searchUsers: loggedInProcedure([UserPermissions.Users_EditAll, UserPermissions.Users_Ban, UserPermissions.Users_EditAllRoles]).input(z.object({
            query: z.string().min(1).max(16)
        })).query(async ({ input, ctx }) => {
            const users = await User.findAll({
                where: {
                    [Op.or]: {
                        displayName: {
                            [Op.iLike]: `%${escapeLike(input.query)}%`
                        },
                        username: {
                            [Op.iLike]: `%${escapeLike(input.query)}%`
                        },
                        discordId: {
                            [Op.iLike]: `%${escapeLike(input.query)}%`
                        },
                        githubId: {
                            [Op.iLike]: `%${escapeLike(input.query)}%`
                        },
                    }
                },
                limit: 10
            });
            return users.map(u => {
                return {
                    ...u.toApiV3(),
                    githubId: u.githubId,
                    discordId: u.discordId,
                };
            });
        }),
    },
    approval: {
        setStatusAsset: loggedInAssetProcedure([UserPermissions.Asset_Approval]).input(z.object({
            status: z.enum(AssetValidStatusesArray),
            reason: z.string().max(1000).optional(),
            sendAlert: z.boolean().default(true)
        })).mutation(async ({ input, ctx }) => {
            await ctx.asset.setStatus(input.status, ctx.user, input.reason ?? `No reason given.`, input.sendAlert).then(asset => {
                return asset.toApiV3();
            }).catch(err => {
                throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR', message: `Error updating asset status: ${parseErrorMessage(err)}` });
            });
        }),
        setStatusProject: loggedInProjectProcedure([UserPermissions.Mods_Approval]).input(z.object({
            status: z.enum(ProjectValidStatusesArray),
            reason: z.string().max(1000).optional(),
            sendAlert: z.boolean().default(true)
        })).mutation(async ({ input, ctx }) => {
            await ctx.project.setStatus(input.status, ctx.user, input.reason ?? `No reason given.`, input.sendAlert).then(project => {
                return project.toApiV3();
            }).catch(err => {
                throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR', message: `Error updating project status: ${parseErrorMessage(err)}` });
            });
        }),
        setStatusVersion: loggedInVersionProcedure([UserPermissions.Mods_Approval]).input(z.object({
            status: z.enum(VersionValidStatusesArray),
            reason: z.string().max(1000).optional(),
            autosetProject: z.boolean().default(true),
            sendAlert: z.boolean().default(true)
        })).mutation(async ({ input, ctx }) => {
            await ctx.version.setStatus(input.status, ctx.user, input.reason ?? `No reason given.`, input.sendAlert).then(async version => {
                if (input.autosetProject && input.status === Status.Verified && ctx.project.status !== Status.Public) {
                    await ctx.project.setStatus(Status.Public, ctx.user, `Automatically setting project verified because a version was verified.`);
                }
                return version.toApiV3();
            }).catch(err => {
                throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR', message: `Error updating version status: ${parseErrorMessage(err)}` });
            });
        }),
        startDecompileVersion: loggedInVersionProcedure({ hasOneOf: [UserPermissions.Mods_Approval] }).mutation(async ({ input, ctx }) => {
            await ctx.version.dotnetDecompile().catch(handleCatch(`starting decompile for version`));
        }),
    },
    game: {
        createGame: loggedInProcedure([UserPermissions.Game_Create]).input(z.object({
            gameName: z.string(),
            displayName: z.string(),
        })).mutation(async ({ ctx, input }) => {
            let existingGame = await Game.findByPk(input.gameName);
            if (existingGame) {
                throw new TRPCError({ code: "CONFLICT", message: `Game with name ${input.gameName} already exists.` });
            }

            let newGame = await Game.create({
                name: input.gameName,
                displayName: input.displayName,
                default: false,
                webhookConfig: [],
            }).catch(handleCatch(`creating game`));
            Logger.log(`New game ${newGame.name} created by admin user ${ctx.userId}`);

            return newGame.toApiV3();
        }),
        editGame: gameProcedure([UserPermissions.Game_Edit]).input(z.object({
            displayName: z.string().optional(),
            categories: z.array(z.string()).optional(),
            platforms: z.array(z.string()).optional(),
        })).mutation(async ({ ctx, input }) => {
            let game = ctx.game;

            if (input.displayName !== undefined) game.displayName = input.displayName;
            if (input.platforms !== undefined) game.platforms = input.platforms;

            if (input.categories !== undefined) {
                await game.setCategories(input.categories).catch(handleCatch(`setting game categories`));
            }

            await game.save().catch(handleCatch(`editing game`));

            Logger.log(`Game ${game.name} edited by admin user ${ctx.userId}`);

            return game.toApiV3();
        }),
        addWebhook: gameProcedure([UserPermissions.Game_Edit]).input(z.object({
            url: z.string(),
            types: z.array(z.enum(WebhookLogType)),
            isAssetWebhook: z.boolean().default(false),
        })).mutation(async ({ ctx, input }) => {
            let webhook = await ctx.game.addWebhook({
                url: input.url,
                types: input.types,
                isAssetWebhook: input.isAssetWebhook,
            }).catch(handleCatch(`adding webhook`));

            Logger.log(`Webhook added to game ${ctx.game.name} by admin user ${ctx.userId}`);
            return ctx.game.getAPIWebhooks();
        }),
        editWebhook: gameProcedure([UserPermissions.Game_Edit]).input(z.object({
            webhookId: z.string(),
            types: z.array(z.enum(WebhookLogType)),
            isAssetWebhook: z.boolean().default(false),
        })).mutation(async ({ ctx, input }) => {
            let existingWebhook = ctx.game.webhookConfig.find(w => w.id === input.webhookId);
            if (!existingWebhook) {
                throw new TRPCError({ code: "NOT_FOUND", message: `Webhook with id ${input.webhookId} not found.` });
            }
            await ctx.game.removeWebhook(input.webhookId).catch(handleCatch(`removing webhook`));
            await ctx.game.addWebhook({
                url: existingWebhook.url,
                types: input.types,
                isAssetWebhook: input.isAssetWebhook,
            }).catch(handleCatch(`editing webhook`));

            Logger.log(`Webhook edited for game ${ctx.game.name} by admin user ${ctx.userId}`);
            return ctx.game.getAPIWebhooks();
        }),
        removeWebhook: gameProcedure([UserPermissions.Game_Edit]).input(z.object({
            webhookId: z.string(),
        })).mutation(async ({ ctx, input }) => {
            await ctx.game.removeWebhook(input.webhookId).catch(handleCatch(`removing webhook`));

            Logger.log(`Webhook removed from game ${ctx.game.name} by admin user ${ctx.userId}`);
            return ctx.game.getAPIWebhooks();
        }),
        createGameVersion: gameProcedure([UserPermissions.Game_EditVersions]).input(z.object({
            version: z.string(),
            groupName: z.string().nullable().optional(),
            steamManifestId: z.string().nullable().optional(),
            oculusBinaryId: z.string().nullable().optional(),
            promoArtUrl: z.string().nullable().optional(),
            announcementUrl: z.string().nullable().optional(),
            releaseDate: z.date().nullable().optional(),
        })).mutation(async ({ ctx, input }) => {
            let existingVersion = await GameVersion.findOne({
                where: {
                    gameName: ctx.game.name,
                    version: input.version,
                },
            });
            if (existingVersion) {
                throw new TRPCError({ code: "CONFLICT", message: `Version ${input.version} already exists for game ${ctx.game.name}.` });
            }
            let newVersion = await GameVersion.create({
                gameName: ctx.game.name,
                version: input.version,
                isDefault: false,
                groupName: input.groupName || null,
                steamManifestId: input.steamManifestId || null,
                oculusBinaryId: input.oculusBinaryId || null,
                promoArtUrl: input.promoArtUrl || null,
                announcementUrl: input.announcementUrl || null,
                releaseDate: input.releaseDate || null,
            }).catch(handleCatch(`creating game version`));
            Logger.log(`New version ${newVersion.version} created for game ${ctx.game.name} by admin user ${ctx.userId}`);
            return newVersion.toApiV3_full();
        }),
        setDefaultVersion: gameProcedure([UserPermissions.Game_EditVersions]).input(z.object({
            versionId: z.number(),
        })).mutation(async ({ ctx, input }) => {
            let version = await GameVersion.findByPk(input.versionId);
            if (!version || version.gameName !== ctx.game.name) {
                throw new TRPCError({ code: "NOT_FOUND", message: `Version with id ${input.versionId} not found for game ${ctx.game.name}.` });
            }
            Logger.log(`Setting version ${version.version} as default for game ${ctx.game.name} by admin user ${ctx.userId}`);
            await version.setDefault().catch(handleCatch(`setting default version`));
            return version.toApiV3_full();
        }),
        setVersionDeprecated: gameProcedure([UserPermissions.Game_EditVersions]).input(z.object({
            versionId: z.number(),
            isDeprecated: z.boolean(),
        })).mutation(async ({ ctx, input }) => {
            let version = await GameVersion.findByPk(input.versionId);
            if (!version || version.gameName !== ctx.game.name) {
                throw new TRPCError({ code: "NOT_FOUND", message: `Version with id ${input.versionId} not found for game ${ctx.game.name}.` });
            }
            version.isDeprecated = input.isDeprecated;
            await version.save().catch(handleCatch(`setting version deprecated`));
            Logger.log(`Set version ${version.version} deprecated status to ${input.isDeprecated} for game ${ctx.game.name} by admin user ${ctx.userId}`);
            return version.toApiV3_full();
        }),
        editGameVersion: gameProcedure([UserPermissions.Game_EditVersions]).input(z.object({
            versionId: z.number(),
            groupName: z.string().max(100).nullable().optional(),
            steamManifestId: z.string().nullable().optional(),
            oculusBinaryId: z.string().nullable().optional(),
            promoArtUrl: z.string().nullable().optional(),
            announcementUrl: z.string().nullable().optional(),
            releaseDate: z.date().nullable().optional(),
        })).mutation(async ({ ctx, input }) => {
            let version = await GameVersion.findByPk(input.versionId);
            if (!version || version.gameName !== ctx.game.name) {
                throw new TRPCError({ code: "NOT_FOUND", message: `Version with id ${input.versionId} not found for game ${ctx.game.name}.` });
            }
            version.groupName = input.groupName ?? version.groupName;
            version.steamManifestId = input.steamManifestId ?? version.steamManifestId;
            version.oculusBinaryId = input.oculusBinaryId ?? version.oculusBinaryId;
            version.promoArtUrl = input.promoArtUrl ?? version.promoArtUrl;
            version.announcementUrl = input.announcementUrl ?? version.announcementUrl;
            version.releaseDate = input.releaseDate ?? version.releaseDate;
            await version.save().catch(handleCatch(`editing game version details`));
            Logger.log(`Edited details for version ${version.version} for game ${ctx.game.name} by admin user ${ctx.userId}`);
            return version.toApiV3_full();
        }),
    },
    project: {
        getFeaturedStatus: loggedInProjectProcedure([UserPermissions.Mods_InternalTags]).query(async ({ ctx }) => {
            return ctx.project.isFeatured;
        }),
        setFeaturedStatus: loggedInProjectProcedure([UserPermissions.Mods_InternalTags]).input(z.object({
            isFeatured: z.boolean(),
        })).mutation(async ({ ctx, input }) => {
            ctx.project.isFeatured = input.isFeatured;
            await ctx.project.save().catch(handleCatch(`setting project featured status`));
            Logger.log(`Set project ${ctx.project.id} featured status to ${input.isFeatured} by admin user ${ctx.userId}`);
            return ctx.project.toApiV3();
        }),
        setNameId: loggedInProjectProcedure({ hasAllOf: [UserPermissions.Mods_Approval, UserPermissions.Mods_EditAll] }).input(z.object({
            nameId: z.string().max(100),
        })).mutation(async ({ ctx, input }) => {
            ctx.project.nameId = input.nameId;
            await ctx.project.save().catch(handleCatch(`setting project nameId`));
            Logger.log(`Set project ${ctx.project.id} nameId to ${input.nameId} by admin user ${ctx.userId}`);
            return ctx.project.toApiV3();
        }),
    },
    version: {
        startDecompile: loggedInVersionProcedure([UserPermissions.Mods_Approval]).mutation(async ({ ctx }) => {
            return await ctx.version.dotnetDecompile().then(() => {
                return `Success`
            }).catch((err) => {
                return parseErrorMessage(err);
            });
        }),
    },
    dev: {
        importFromJson: loggedInProcedure([UserPermissions.Administrative_Tasks])
            .mutation(async ({ input, ctx }) => {
                Logger.log(`Starting import from zip by admin user ${ctx.userId}`);
                if (fs.existsSync(`./storage/database.json`)) {
                    try {
                        await ctx.db.sequelize.dropSchema(ctx.db.schemaName, {});
                        await ctx.db.createSchema(ctx.db.schemaName);
                        await ctx.db.migrate();
                        ctx.db.loadTables();
                    } catch (err) {
                        Logger.error(`Error resetting database schema: ${err}`);
                        throw new TRPCError({ code: `INTERNAL_SERVER_ERROR`, message: `Failed to reset database schema` });
                    }
                    ctx.db.importFromFile(`./storage/database.json`);
                    Logger.log(`Imported database.json by admin user ${ctx.userId}`);
                    fs.renameSync(`./storage/database.json`, `./storage/database-imported.json`);
                    return { message: `Imported database.json successfully` };
                } else {
                    throw new TRPCError({ code: `NOT_FOUND`, message: `database.json not found.` });
                }
            }),
        exportDB: loggedInProcedure([UserPermissions.Advanced_Admin_Tasks]).mutation(async ({ ctx }) => {
            Logger.log(`Starting export of the database by admin user ${ctx.userId}`);
            let data = await ctx.db.export();
            fs.writeFileSync(`./storage/database.json`, JSON.stringify(data));
        }),
        getAdminLogs: loggedInProcedure([UserPermissions.Administrative_Tasks])
            .query(async ({ input, ctx }) => {
                Logger.log(`User ${ctx.userId} fetching admin logs for the last 5 minutes`);
                return Logger.getLogs(new Date(Date.now() - 1000 * 60 * 15)); // last 15 minutes
            }),
        subscribeAdminLogs: loggedInProcedure([UserPermissions.Administrative_Tasks])
            // .input(z.object({
            //     logLevel: z.enum(LogLevel)
            // }))
            .subscription(async function* (opts) {
                Logger.log(`User ${opts.ctx.userId} subscribed to admin logs`);

                opts.signal?.addEventListener('abort', () => {
                    Logger.log(`User ${opts.ctx.userId} unsubscribed from admin logs`);
                });

                for await (const [data] of on(Logger.stream, 'log', {
                    // Passing the AbortSignal from the request automatically cancels the event emitter when the request is aborted
                    signal: opts.signal,
                })) {
                    const entry = data as LogEntry;
                    yield entry;
                }
            }),
        importFakeData: loggedInProcedure([UserPermissions.Advanced_Admin_Tasks])
            .mutation(async ({ ctx }) => {
                if (!EnvConfig.isDevMode) {
                    throw new TRPCError({ code: `FORBIDDEN`, message: `Cannot import fake data in a non-development environment.` });
                }
                Logger.log(`Starting import of fake data by admin user ${ctx.userId}`);
                ctx.db.importFromFile().then(() => {
                    Logger.log(`Fake data imported by admin user ${ctx.userId}`);
                    return { message: `Fake data imported successfully` };
                }).catch((e) => {
                    Logger.error(`Error importing fake data by admin user ${ctx.userId}: ${e}`);
                    throw new TRPCError({ code: `INTERNAL_SERVER_ERROR`, message: `Failed to import fake data` });
                });
            }),
        impersonateTestUser: loggedInProcedure({ hasAllOf: [UserPermissions.Administrative_Tasks, UserPermissions.Users_EditAll] })
            .mutation(async ({ ctx }) => {
                Logger.warn(`Admin user ${ctx.userId} started impersonating test user (ID: ${DEFAULT_TEST_USER_ID})`);

                let allGamesPermObject: { [key: string]: UserPermissions[] } = await Game.findAll().then(games => {
                    let obj: { [key: string]: UserPermissions[] } = {};
                    for (let game of games) {
                        obj[game.id] = defaultGamePermissions;
                    }
                    return obj;
                }).catch((err) => {
                    Logger.error(`Error fetching games from database: ${parseErrorMessage(err)}`);
                    throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR', message: `Internal server error.` });
                });
                let roles = {
                    sitewide: [...defaultSitewidePermissions, UserPermissions.C_System, UserPermissions.C_Developer],
                    perGame: allGamesPermObject,
                };
                let testUser = await User.findOrCreate({
                    where: { id: DEFAULT_TEST_USER_ID },
                    defaults: {
                        id: DEFAULT_TEST_USER_ID,
                        username: `testuser`,
                        displayName: `Test User`,
                        bio: `Test user for development purposes.`,
                        permissions: roles,
                    },
                });

                ctx.req.session.userId = testUser[0].id;
                ctx.req.session.save();
                return { message: `Impersonated test user successfully` };
            }),
        impersonateBSMGModdersUser: loggedInProcedure({ hasAllOf: [UserPermissions.Administrative_Tasks, UserPermissions.Users_EditAll] }).mutation(async ({ ctx }) => {
            Logger.warn(`Admin user ${ctx.userId} started impersonating BSMG Modders user (ID: ${DEFAULT_BSMG_MODDERS_USER_ID})`);

            let allGamesPermObject: { [key: string]: UserPermissions[] } = await Game.findAll().then(games => {
                let obj: { [key: string]: UserPermissions[] } = {};
                for (let game of games) {
                    obj[game.id] = defaultGamePermissions;
                }
                return obj;
            }).catch((err) => {
                Logger.error(`Error fetching games from database: ${parseErrorMessage(err)}`);
                throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR', message: `Internal server error.` });
            });

            let testUser = await User.findOrCreate({
                where: { id: DEFAULT_BSMG_MODDERS_USER_ID },
                defaults: {
                    id: DEFAULT_BSMG_MODDERS_USER_ID,
                    username: `bsmgmodders`,
                    displayName: `BSMG`,
                    bio: `A user representing the all of the modders in BSMG that make mods for Beat Saber. See the [BSMG Wiki](https://bsmg.wiki/about/modders.html) to see the people who make it possible.`,
                    avatarUrl: `https://github.com/bsmg.png`,
                    permissions: {
                        sitewide: [...defaultSitewidePermissions, UserPermissions.C_System, UserPermissions.C_Modder, UserPermissions.C_BSMG_Staff],
                        perGame: allGamesPermObject,
                    },
                },
            });

            ctx.req.session.userId = testUser[0].id;
            ctx.req.session.save();
            return { message: `Impersonated BSMG Modders user successfully` };
        }),
        recalcAutomaticStatusChangeTimes: loggedInProcedure([UserPermissions.Administrative_Tasks]).mutation(async ({ ctx }) => {
            Logger.log(`Recalculating automatic status change times by admin user ${ctx.userId}`);
            Version.findAll({
                where: {
                    status: [Status.NonDefault_Testing, Status.Testing, Status.Queue]
                },
                include: [GameVersion]
            }).then(versions => {
                for (const version of versions) {
                    let hasNonDeprecated = version.supportedGameVersions.some(gv => !gv.isDeprecated);
                    if (version.status === Status.Queue) {
                        if (hasNonDeprecated) {
                            version.nextStatusChangeTime = null;
                        } else {
                            Logger.debug(`Version ${version.id} is in the queue but has no default game version. Setting next status change time.`);
                            version.nextStatusChangeTime = new Date(new Date().getTime() + EnvConfig.gaf.nonDefaultQueueToTestingAutomaticTime);
                        }
                    } else if (version.status === Status.Testing) {
                        Logger.debug(`Version ${version.id} is in testing. Setting next status change time.`);
                        version.nextStatusChangeTime = new Date(new Date().getTime() + EnvConfig.gaf.verifiedTestingAutomaticTime);
                    } else if (version.status === Status.NonDefault_Testing) {
                        Logger.debug(`Version ${version.id} is in non-default testing. Setting next status change time.`);
                        version.nextStatusChangeTime = new Date(new Date().getTime() + EnvConfig.gaf.oldTestingToVerifiedAutomaticTime);
                    }
                    version.save();
                }
            }).catch(handleCatch(`fetching versions for recalculation`));

            return { message: `Recalculated automatic status change times successfully` };
        }),
        deleteThing: loggedInProcedure([UserPermissions.Administrative_Tasks])
            .input(z.object({
                thingType: z.enum(['asset', 'project', 'version']),
                id: z.number()
            }))
            .mutation(async ({ ctx, input }) => {
                Logger.log(`Deleting ${input.thingType} ${input.id}, by admin user ${ctx.userId}`);
                try {
                    if (input.thingType === 'asset') {
                        let asset = await Asset.findByPk(input.id);
                        if (asset) {
                            fs.rmSync(path.join(asset.folderPath), { recursive: true, force: true });
                            await asset.destroy();
                        }
                    } else if (input.thingType === 'project') {
                        let project = await Project.findByPk(input.id);
                        if (project) {
                            const versions = await Version.findAll({ where: { projectId: project.id } });
                            for (let version of versions) {
                                fs.rmSync(path.join(version.versionFolderPath), { recursive: true, force: true });
                                await version.destroy();
                            }
                            fs.rmSync(path.join(project.folderPath), { recursive: true, force: true });
                            await project.destroy();
                        }
                    } else if (input.thingType === 'version') {
                        let version = await Version.findByPk(input.id);
                        if (version) {
                            fs.rmSync(path.join(version.versionFolderPath), { recursive: true, force: true });
                            await version.destroy();
                        }
                    }
                } catch (error) {
                    Logger.error(`Error deleting ${input.thingType} ${input.id}: ${parseErrorMessage(error)}`);
                    throw new TRPCError({
                        code: 'INTERNAL_SERVER_ERROR',
                        message: `Failed to delete ${input.thingType} ${input.id}: ${parseErrorMessage(error)}`
                    });
                }
                return { message: `Deleted thing successfully` };
            })
    }
});