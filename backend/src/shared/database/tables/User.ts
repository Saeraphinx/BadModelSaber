import { AfterValidate, AllowNull, BelongsToMany, Column, CreatedAt, DataType, Default, DeletedAt, Model, Table, Unique, UpdatedAt } from "sequelize-typescript";
import { CreationAttributes, CreationOptional, InferAttributes, InferCreationAttributes, NonAttribute, Op, Sequelize, WhereOptions } from "sequelize";
import { AlertType, UserPlatform, UserApiV3, UserPermissions, PlatformType, UserPublicApiV2, dbId, userPermissionsSchema, userPlatformSchema, Status, RequestType, WebhookLogType } from "../DBExtras.ts";
import { Alert } from "./Alert.ts";
import { Logger } from "../../Logger.ts";
import z from "zod";
import { Literal } from "sequelize/lib/utils";
import { parseErrorMessage } from "../../Tools.ts";
import { Asset } from "./Asset.ts";
import { Version } from "./Version.ts";
import { ThingRequest } from "./ThingRequest.ts";
import { Translation } from "./Translation.ts";
import { Project } from "./Project.ts";
import { ProjectAuthor } from "./Junctions.ts";
import { WebhookPayloadGenerator, Webhooks } from "../../Webhooks.ts";
import { Game } from "./Game.ts";

export const DEFAULT_SYSTEM_USER_ID = 5;
export const DEFAULT_TEST_USER_ID = 6;
export const DEFAULT_BSMG_MODDERS_USER_ID = 999;

export const defaultSitewidePermissions = [UserPermissions.Users_EditSelf];
export const defaultGamePermissions = [UserPermissions.Asset_Create, UserPermissions.Asset_Edit, UserPermissions.Mods_Create, UserPermissions.Mods_Edit]
export async function getDefaultPermissions(): Promise<{
    sitewide: UserPermissions[];
    perGame: Record<string, UserPermissions[]>;
}> {
    let allGameNames = await Game.findAll({ attributes: ['name'] }).then(games => games.map(g => g.name));
    let defaultPermissions: {
        sitewide: UserPermissions[];
        perGame: Record<string, UserPermissions[]>;
    } = {
        sitewide: defaultSitewidePermissions,
        perGame: {},
    }
    for (const gameName of allGameNames) {
        defaultPermissions.perGame[gameName] = defaultGamePermissions;
    }
    return defaultPermissions;
}

export type UserEditable = Pick<InferAttributes<User>, "displayName" | "bio">
export type UserInfer = InferAttributes<User>;
@Table({
    tableName: `users`,
    modelName: `User`,
    timestamps: true,
    paranoid: true,
})
export class User extends Model<InferAttributes<User>, InferCreationAttributes<User>> {
    // #region Columns
    @Column({
        type: DataType.INTEGER,
        allowNull: false,
        primaryKey: true,
        defaultValue: Sequelize.literal(`nextval('global_id_seq')`),
    })
    declare id: CreationOptional<number>;

    @AllowNull(true)
    @Unique
    @Column(DataType.STRING(32))
    declare discordId: string | null;

    @AllowNull(true)
    @Unique
    @Column(DataType.STRING(32))
    declare githubId: string | null;

    @AllowNull(false)
    @Column(DataType.STRING)
    declare username: string;

    @AllowNull(false)
    @Default("")
    @Column(DataType.STRING)
    declare displayName: CreationOptional<string>;

    @AllowNull(false)
    @Default("")
    @Column(DataType.TEXT)
    declare bio: CreationOptional<string>;

    @AllowNull(false)
    @Default([])
    @Column(DataType.JSONB)
    declare userPlatforms: CreationOptional<UserPlatform[]>;

    @AllowNull(false)
    @Default("https://cdn.discordapp.com/embed/avatars/0.png")
    @Column(DataType.STRING)
    declare avatarUrl: CreationOptional<string>;

    @AllowNull(false)
    @Default({ sitewide: [], perGame: {} })
    @Column(DataType.JSONB)
    declare permissions: CreationOptional<{
        perGame: Record<string, UserPermissions[]>,
        sitewide: UserPermissions[]
    }>;

    @AllowNull(false)
    @Default(false)
    @Column(DataType.BOOLEAN)
    declare shouldDmAlerts: CreationOptional<boolean>;

    @AllowNull(false)
    @Default(false)
    @Column(DataType.BOOLEAN)
    declare hideGithubId: CreationOptional<boolean>;

    @AllowNull(false)
    @Default(false)
    @Column(DataType.BOOLEAN)
    declare hideDiscordId: CreationOptional<boolean>;

    @AllowNull(false)
    @Default(true)
    @Column(DataType.BOOLEAN)
    declare allowDiscordSignin: CreationOptional<boolean>;

    @AllowNull(false)
    @Default(true)
    @Column(DataType.BOOLEAN)
    declare allowGithubSignin: CreationOptional<boolean>;

    @AllowNull(false)
    @Default(false)
    @Column(DataType.BOOLEAN)
    declare allowGithubPatSignin: CreationOptional<boolean>;

    @BelongsToMany(() => Project, () => ProjectAuthor)
    declare authoredProjects: NonAttribute<Project[]>;

    @CreatedAt
    declare readonly createdAt: CreationOptional<Date>;
    @UpdatedAt
    declare readonly updatedAt: CreationOptional<Date>;
    @DeletedAt
    declare readonly deletedAt: CreationOptional<Date> | null;
    // #endregion

    // #region Validators
    public static validator = z.object({
        id: dbId,
        discordId: z.string().max(32).nullable(),
        githubId: z.string().max(32).nullable(),
        username: z.string().max(255),
        displayName: z.string().max(255),
        bio: z.string(),
        userPlatforms: z.array(userPlatformSchema),
        avatarUrl: z.url(),
        permissions: z.object({
            perGame: z.record(z.string(), z.array(z.enum(UserPermissions).exclude(Object.values(UserPermissions).filter((i) =>
                i.startsWith(`cos_`) &&
                i.startsWith(`secret`) &&
                i.includes(`user`) &&
                i !== `game_create` &&
                i.includes(`admin`)) as any))),
            sitewide: z.array(z.enum(UserPermissions))
        }),
        shouldDmAlerts: z.boolean(),
        hideGithubId: z.boolean(),
        hideDiscordId: z.boolean(),
        allowDiscordSignin: z.boolean(),
        allowGithubSignin: z.boolean(),
        allowGithubPatSignin: z.boolean(),
        createdAt: z.date(),
        updatedAt: z.date(),
        deletedAt: z.date().nullable()
    }) satisfies z.ZodType<UserInfer>;

    public static validatorCreation = z.object({
        ...User.validator.shape,
        id: z.union([User.validator.shape.id, z.instanceof(Literal)]).nullish(),
        discordId: User.validator.shape.discordId.nullish(),
        githubId: User.validator.shape.githubId.nullish(),
        displayName: User.validator.shape.displayName.nullish(),
        bio: User.validator.shape.bio.nullish(),
        avatarUrl: User.validator.shape.avatarUrl.nullish(),
        userPlatforms: User.validator.shape.userPlatforms.nullish(),
        permissions: User.validator.shape.permissions.nullish(),
        shouldDmAlerts: User.validator.shape.shouldDmAlerts.nullish(),
        hideGithubId: User.validator.shape.hideGithubId.nullish(),
        hideDiscordId: User.validator.shape.hideDiscordId.nullish(),
        allowDiscordSignin: User.validator.shape.allowDiscordSignin.nullish(),
        allowGithubSignin: User.validator.shape.allowGithubSignin.nullish(),
        createdAt: User.validator.shape.createdAt.nullish(),
        updatedAt: User.validator.shape.updatedAt.nullish(),
        deletedAt: User.validator.shape.deletedAt.nullish(),
    });

    public static validateExtended(data: User | UserInfer): string | null {
        //if (!data.githubId && !data.discordId && data.id >= 10) return `User must have at least one of discordId or githubId`;

        // no cos roles in pergame perms
        for (const game in data.permissions.perGame) {
            if (data.permissions.perGame[game].some(r => r.startsWith(`cos_`))) {
                return `Cosmetic roles cannot be assigned as per-game permissions (game: ${game})`;
            }
        }

        if (data.permissions.sitewide.includes(UserPermissions.C_Banned)) {
            let hasOtherRoles = Object.values(data.permissions.perGame).some(perms => perms.length > 0) || data.permissions.sitewide.some(perm => perm !== UserPermissions.C_Banned);
            if (hasOtherRoles) return `User with C_Banned role cannot have any other roles`
        };
        return null;
    }

    @AfterValidate
    private static async runValidators(user: User) {
        if (user.isNewRecord) {
            await User.validatorCreation.parseAsync(user).catch(err => {
                Logger.warn(`DB Validator failed - ${parseErrorMessage(err)}`);
                throw err
            });
        } else {
            await User.validator.parseAsync(user).catch(err => {
                Logger.warn(`DB Validator failed - ${parseErrorMessage(err)}`);
                throw err
            });
        }
        let isNotValid = User.validateExtended(user);
        if (isNotValid) {
            throw new Error(isNotValid);
        }
    }
    // #endregion
    // #region getAllowedStatuses
    public static getAllowedStatuses(user?: User | null, type: `asset` | `mod` = `asset`, gameName?: string): Status[] {
        if (user) {
            return user.getAllowedStatuses(type, gameName);
        } else {
            return [Status.Public, Status.Verified, Status.Unverified, Status.Queue, Status.Testing, Status.NonDefault_Testing];
        }
    }

    public getAllowedStatuses(type: `asset` | `mod`, gameName?: string): Status[] {
        if (type === `asset`) {
            if (this.checkRoles([UserPermissions.Asset_ViewAll], gameName)) {
                return Object.values(Status);
            }
        } else {
            if (this.checkRoles([UserPermissions.Mods_ViewAll], gameName)) {
                return Object.values(Status);
            }
        }

        //if (this.checkRoles([UserPermissions.Secret_Features])) {
            // return [Status.Public, Status.Verified, Status.Unverified, Status.Queue, Status.Testing, Status.NonDefault_Testing];
        // } else {
        return [Status.Public, Status.Verified, Status.Unverified, Status.Queue, Status.Testing, Status.NonDefault_Testing];
        // }
    }

    // #endregion
    // #region createAlert
    public createAlert(data: {
        type: AlertType;
        assetId?: number | null;
        versionId?: number | null;
        projectId?: number | null;
        requestId?: number | null;
        header: string;
        message: string;
    }, shouldDM = true): Promise<Alert> {
        return User.createAlert(this.id, {
            ...data,
        }, this, shouldDM);
    }

    public static createAlert(userId: number, data: {
        type: AlertType;
        assetId?: number | null;
        versionId?: number | null;
        projectId?: number | null;
        requestId?: number | null;
        header: string;
        message: string;
    }, user?: User, shouldDM = true): Promise<Alert> {
        Logger.debug(`Creating alert for user ${userId}: ${data.header}`);
        return Alert.create({
            ...data,
            userId: userId,
            read: false,
            discordMessageSent: !(user?.shouldDmAlerts ?? false), // if user doesn't want DMs, we consider the alert "sent" for the purposes of not trying to send a DM
        }).then(alert => {
            Logger.debug(`Created alert ${alert.id} for user ${userId}: '${data.header}'`);
            if (shouldDM && user && user.shouldDmAlerts) {
                Logger.debug(`Sending DM alert to user ${userId} for alert ${alert.id}`);
                // send discord DM
                // we don't await this, because we don't want to block the main thread if discord is having issues
                alert.sendDiscordMessage(user).catch(err => {
                    Logger.warn(`Failed to send Discord DM for alert ${alert.id} to user ${userId}: ${parseErrorMessage(err)}`);
                });
            }
            return alert;
        }).catch(err => {
            Logger.error(`Failed to create alert '${data.header}' for user ${userId}: ${parseErrorMessage(err)}`);
            throw err;
        });
    }
    // #endregion

    // #region checkRoles
    public checkRoles(hasOneOf: UserPermissions[], gameName?: string): boolean;
    public checkRoles(roles: {
        hasAllOf?: UserPermissions[],
        hasOneOf?: UserPermissions[],
        denied?: UserPermissions[]
    }, gameName?: string): boolean;
    public checkRoles(roles: UserPermissions[] | { hasAllOf?: UserPermissions[], hasOneOf?: UserPermissions[], denied?: UserPermissions[] }, gameName?: string): boolean {
        const { hasAllOf, hasOneOf, denied } = Array.isArray(roles) ? { hasOneOf: roles } : roles;
        const has = (role: UserPermissions): boolean => {
            if (this.permissions.sitewide.includes(role)) return true;
            if (gameName === `any`) {
                return Object.values(this.permissions.perGame).some(gameRoles => gameRoles.includes(role));
            }
            if (gameName) {
                return this.permissions.perGame[gameName]?.includes(role) ?? false;
            }
            return false;
        };

        return (hasAllOf ? hasAllOf.every(has) : true) &&
            (hasOneOf ? hasOneOf.some(has) : true) &&
            (denied ? denied.every(role => !has(role)) : true);

    }
    // #endregion
    // #region Get Valid Reports Types for User
    public getValidReportTypes(gameName?: string): RequestType[] {
        let allowedReportTypes: RequestType[] = [];
        if (this.checkRoles([UserPermissions.Requests_ViewAssets, UserPermissions.Requests_ViewAll], gameName)) {
            allowedReportTypes.push(RequestType.Asset_Credit, RequestType.Asset_Link, RequestType.Asset_Report);
        }
        if (this.checkRoles([UserPermissions.Requests_ViewUsers, UserPermissions.Requests_ViewAll], gameName)) {
            allowedReportTypes.push(RequestType.User_Report);
        }
        if (this.checkRoles([UserPermissions.Requests_ViewMods, UserPermissions.Requests_ViewAll], gameName)) {
            allowedReportTypes.push(RequestType.Project_Report, RequestType.Version_Report);
        }
        if (this.checkRoles([UserPermissions.Requests_ViewUsers, UserPermissions.Requests_ViewAll])) {
            allowedReportTypes.push(RequestType.User_Report);
        }
        return allowedReportTypes;
    }

    // #endregion
    public static async checkIfExists(id: number): Promise<boolean> {
        return await User.findByPk(id, { attributes: ['id'] }) ? true : false;
    }

    public async migrateUserItems(newUser: User) {
        Logger.info(`Migrating items from user ${this.id} to user ${newUser.id}`);
        let migrationPromises = [];

        migrationPromises.push(
            Alert.update({ userId: newUser.id }, { where: { userId: this.id }, hooks: false }),
            Asset.update({ uploaderId: newUser.id }, { where: { uploaderId: this.id }, hooks: false }),
            Asset.update({ collaboratorIds: Sequelize.literal(`array_replace("collaboratorIds", ${this.id}, ${newUser.id})`) }, { where: { collaboratorIds: { [Op.contains]: [this.id] } }, hooks: false }),
            ThingRequest.update({ requesterId: newUser.id }, { where: { requesterId: this.id }, hooks: false }),
            ThingRequest.update({ requestResponseBy: newUser.id }, { where: { requestResponseBy: this.id }, hooks: false }),
            Translation.update({ translatedBy: newUser.id }, { where: { translatedBy: this.id }, hooks: false }),
            (async () => {
                const authoredProjectRows = await ProjectAuthor.findAll({
                    where: { userId: this.id },
                });

                if (authoredProjectRows.length === 0) {
                    return;
                }

                const projectIds = [...new Set(authoredProjectRows.map((row) => row.projectId))];
                const existingNewUserRows = await ProjectAuthor.findAll({
                    where: {
                        userId: newUser.id,
                        projectId: { [Op.in]: projectIds },
                    },
                });
                const existingProjectIds = new Set(existingNewUserRows.map((row) => row.projectId));
                const rowsToCreate = projectIds
                    .filter((projectId) => !existingProjectIds.has(projectId))
                    .map((projectId) => ({
                        projectId,
                        userId: newUser.id,
                    }));

                if (rowsToCreate.length > 0) {
                    await ProjectAuthor.bulkCreate(rowsToCreate as any);
                }

                await ProjectAuthor.destroy({ where: { userId: this.id } });
            })(),
            Project.update({ collaboratorIds: Sequelize.literal(`array_replace("collaboratorIds", ${this.id}, ${newUser.id})`) }, { where: { collaboratorIds: { [Op.contains]: [this.id] } }, hooks: false }),
            Project.update({ lastUpdatedById: newUser.id }, { where: { lastUpdatedById: this.id }, hooks: false }),
            Project.update({ lastApprovedById: newUser.id }, { where: { lastApprovedById: this.id }, hooks: false }),
            Version.update({ uploaderId: newUser.id }, { where: { uploaderId: this.id }, hooks: false }),
            Version.update({ lastApprovedById: newUser.id }, { where: { lastApprovedById: this.id }, hooks: false }),
            Version.update({ lastUpdatedById: newUser.id }, { where: { lastUpdatedById: this.id }, hooks: false }),
            // update statusHistory userIds in Asset and Version
            ThingRequest.findAll().then(requests => {
                return Promise.all(requests.map(async request => {
                    request.messages = request.messages.map(message => {
                        if (message.userId === this.id) {
                            message.userId = newUser.id;
                        }
                        return message;
                    });
                    return request.save({ hooks: false });
                }));
            }),
            Project.findAll().then(projects => {
                return Promise.all(projects.map(async project => {
                    project.statusHistory = project.statusHistory.map(entry => {
                        if (entry.userId === this.id) {
                            entry.userId = newUser.id;
                        }
                        return entry;
                    });
                    return project.save({ hooks: false });
                }));
            }),
            Asset.findAll().then(assets => {
                return Promise.all(assets.map(async asset => {
                    asset.statusHistory = asset.statusHistory.map(entry => {
                        if (entry.userId === this.id) {
                            entry.userId = newUser.id;
                        }
                        return entry;
                    });
                    return asset.save({ hooks: false });
                }));
            }),
            Version.findAll().then(versions => {
                return Promise.all(versions.map(async version => {
                    version.statusHistory = version.statusHistory.map(entry => {
                        if (entry.userId === this.id) {
                            entry.userId = newUser.id;
                        }
                        return entry;
                    });
                    return version.save({ hooks: false });
                }));
            })
        )

        await Promise.all(migrationPromises);
    }

    public static mergeRoles(p1: {
        perGame: Record<string, UserPermissions[]>,
        sitewide: UserPermissions[]
    }, p2: {
        perGame: Record<string, UserPermissions[]>,
        sitewide: UserPermissions[]
    }): {
        perGame: Record<string, UserPermissions[]>,
        sitewide: UserPermissions[]
    } {
        const mergedPerGame: Record<string, UserPermissions[]> = {};
        const mergedSitewide: UserPermissions[] = Array.from(new Set([...p1.sitewide, ...p2.sitewide]));

        for (const game in p1.perGame) {
            mergedPerGame[game] = Array.from(new Set([...(p1.perGame[game] || []), ...(p2.perGame[game] || [])]));
        }

        for (const game in p2.perGame) {
            if (!mergedPerGame[game]) {
                mergedPerGame[game] = Array.from(new Set(p2.perGame[game]));
            }
        }

        return {
            perGame: mergedPerGame,
            sitewide: mergedSitewide
        };
    }

    public canUserBeBanned(): boolean {
        if (this.checkRoles([UserPermissions.C_Banned])) {
            return false;
        }

        if (this.checkRoles({
            hasOneOf: [UserPermissions.Advanced_Admin_Tasks, UserPermissions.Administrative_Tasks, UserPermissions.Users_EditAllRoles]
        })) {
            return false;
        }
        return true;
    }

    // #region Reports
    public async report(reportedBy: User, reason: string): Promise<ThingRequest> {
        let existingRequests = await ThingRequest.findAll({
            where: {
                requestResponseBy: null,
                refrencedId: this.id,
                requestType: RequestType.User_Report
            }
        });

        if (existingRequests.length > 0) {
            Logger.log(`User ${reportedBy.id} attempted to report user ${this.id} but a report already exists.`);
            return existingRequests[0];
        }

        Logger.log(`Creating report request for user ${this.id} by user ${reportedBy.id} for reason: ${reason}`);
        return await ThingRequest.create({
            refrencedId: this.id,
            requesterId: reportedBy.id,
            requestType: RequestType.User_Report,
            requestResponseBy: null,
            messages: [{
                userId: reportedBy.id,
                message: reason,
                timestamp: new Date().toISOString(),
            }],
        }).then(async (request) => {
            Webhooks.sendWebhookLog((await Game.defaultGame).name, WebhookLogType.NewReport, false, WebhookPayloadGenerator.generateNewReportEmbedPayload(request, this, reportedBy, reason));
            return request;
        }).catch(err => {
            Logger.error(`Failed to create report request for user ${this.id} by user ${reportedBy.id}: ${err}`);
            throw err;
        });
    }
    // #endregion

    public toApiV3(): UserApiV3 {
        return {
            id: this.id,
            githubId: this.hideGithubId ? null : this.githubId,
            discordId: this.hideDiscordId ? null : this.discordId,
            username: this.username,
            userPlatforms: this.userPlatforms,
            displayName: this.displayName ?? this.username,
            permissions: this.permissions,
            bio: this.bio,
            avatarUrl: this.avatarUrl,
        };
    }

    public toApiV2(): UserPublicApiV2 {
        return {
            id: this.id,
            username: this.username,
            githubId: this.hideGithubId ? null : this.githubId,
            sponsorUrl: null,
            displayName: this.displayName ?? this.username,
            roles: {
                sitewide: [],
                perGame: {},
            },
            bio: this.bio,
            createdAt: this.createdAt,
            updatedAt: this.updatedAt,
        };
    }
}