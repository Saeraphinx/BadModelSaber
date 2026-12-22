import { CreationOptional, InferAttributes, InferCreationAttributes, NonAttribute, Op, WhereOptions } from "sequelize";
import { AfterCreate, AfterUpdate, AfterValidate, AllowNull, BeforeCreate, BeforeValidate, BelongsTo, BelongsToMany, Column, CreatedAt, DataType, Default, DeletedAt, ForeignKey, Model, Sequelize, Table, UpdatedAt } from "sequelize-typescript";
import { AIUsageType, AlertType, ContentHash, ContentHashSchema, Dependency, DependencySchema, ModApiV1, ModVersionsApiv2, RequestType, Status, StatusHistory, statusHistorySchema, UserPermissions, VersionApiV3, WebhookLogType } from "../DBExtras.ts";
import { SemVer, parse } from "semver";
import { Project } from "./Project.ts";
import { DEFAULT_BSMG_MODDERS_USER_ID, User } from "./User.ts";
import z from "zod/v4";
import { Logger } from "../../Logger.ts";
import { GameVersion } from "./GameVersion.ts";
import { VersionGameVersion } from "./Junctions.ts";
import { Literal } from "sequelize/lib/utils";
import { EnvConfig } from "../../EnvConfig.ts";
import path from "path";
import JSZip from "jszip";
import fs from "fs";
import { decompile } from "@umbranoxio/difflux";
import { WebhookPayloadGenerator, Webhooks } from "../../Webhooks.ts";
import { Alert, AlertInfer, AlertTemplates } from "./Alert.ts";
import { ThingRequest } from "./ThingRequest.ts";
import { getManifestFromZip } from "../../ModParser.ts";

export type VersionInfer = InferAttributes<Version>;
export type VersionAllowedEdit = Partial<Pick<Version, `semver` | `dependencies`>> & {
    supportedGameVersionIds?: number[];
};
export type VersionWhereOptions = WhereOptions<Version>;
export type VersionValidStatuses = Status.Verified | Status.Unverified | Status.Queue | Status.Testing | Status.NonDefault_Testing | Status.Private | Status.Removed;
export const VersionValidStatusesArray = [Status.Verified, Status.Unverified, Status.Queue, Status.Testing, Status.NonDefault_Testing, Status.Private, Status.Removed] as const;

@Table({
    tableName: `versions`,
    modelName: `Version`,
    timestamps: true,
    paranoid: true,
})
export class Version extends Model<InferAttributes<Version>, InferCreationAttributes<Version>> {
    // #region Columns
    @Column({
        type: DataType.INTEGER,
        allowNull: false,
        primaryKey: true,
        defaultValue: Sequelize.literal(`nextval('global_id_seq')`),
    })
    declare readonly id: CreationOptional<number>;

    @AllowNull(false)
    @ForeignKey(() => Project)
    @Column(DataType.INTEGER)
    declare projectId: number;
    @BelongsTo(() => Project, `projectId`)
    declare _project: NonAttribute<Promise<Project | null>>;

    @AllowNull(false)
    @ForeignKey(() => User)
    @Column(DataType.INTEGER)
    declare uploaderId: number;
    @BelongsTo(() => User, `uploaderId`)
    declare _uploader: NonAttribute<Promise<User | null>>;

    @Column({
        type: DataType.STRING,
        allowNull: false,
        get() {
            const rawValue = this.getDataValue(`semver`);
            return parse(rawValue, { loose: true }, false);
        },
        set(value: SemVer) {
            this.setDataValue(`semver`, value.raw);
        }
    })
    declare semver: SemVer;

    /**
     * Uses `$set`, `$get`, `$add` functions fpr editing, see https://github.com/sequelize/sequelize-typescript?tab=readme-ov-file#type-safe-usage-of-auto-generated-functions
     *
     * @type {NonAttribute<GameVersion[]>}
     * @memberof Version
     */
    @BelongsToMany(() => GameVersion, () => VersionGameVersion)
    declare supportedGameVersions: NonAttribute<GameVersion[]>;

    @AllowNull(false)
    @Column(DataType.STRING)
    declare status: CreationOptional<VersionValidStatuses>;

    @AllowNull(false)
    @Column(DataType.ARRAY(DataType.JSONB))
    declare dependencies: Dependency[];

    @AllowNull(false)
    @Column(DataType.STRING)
    declare platform: string; // pulled from the parent Game's platforms

    @AllowNull(false)
    @Column(DataType.STRING)
    declare zipHash: string;

    @AllowNull(false)
    @Column(DataType.ARRAY(DataType.JSONB))
    declare contentHashes: ContentHash[];

    @AllowNull(true)
    @Default(null)
    @Column(DataType.INTEGER)
    declare lastApprovedById: CreationOptional<number> | null;

    @AllowNull(false)
    @Column(DataType.INTEGER)
    declare lastUpdatedById: number;

    @AllowNull(false)
    @Column(DataType.INTEGER)
    declare fileSize: number;

    @AllowNull(false)
    @Column(DataType.STRING)
    declare baseFileName: CreationOptional<string>

    @AllowNull(false)
    @Default([])
    @Column(DataType.ARRAY(DataType.JSONB))
    declare statusHistory: CreationOptional<StatusHistory[]>;

    @AllowNull(true)
    @Default(`none`)
    @Column(DataType.STRING)
    declare aiUsageType: AIUsageType;

    @Column({
        type: DataType.STRING,
        allowNull: true,
        defaultValue: null,
        get() {
            const rawValue = this.getDataValue(`nextStatusChangeTime`);
            if (rawValue) {
                return new Date(rawValue);
            } else {
                return null;
            }
        },
        set(value: Date | null) {
            this.setDataValue(`nextStatusChangeTime`, value?.toISOString() ?? null);
        }
    })
    declare nextStatusChangeTime: CreationOptional<Date> | null;

    @CreatedAt
    declare readonly createdAt: CreationOptional<Date>;
    @UpdatedAt
    declare readonly updatedAt: CreationOptional<Date>;
    @DeletedAt
    declare readonly deletedAt: CreationOptional<Date> | null;


    get uploader(): NonAttribute<Promise<User | null>> {
        if (this._uploader) {
            return Promise.resolve(this._uploader) || null;
        } else {
            Logger.debug(`User not loaded, fetching from DB for uploaderId: ${this.uploaderId}`);
            this._uploader = User.findByPk(this.uploaderId) || null;
            return this._uploader;
        }
    }

    get project(): NonAttribute<Promise<Project | null>> {
        if (this._project) {
            return Promise.resolve(this._project) || null;
        } else {
            Logger.debug(`Project not loaded, fetching from DB for projectId: ${this.projectId}`);
            this._project = Project.findByPk(this.projectId, {
                include: [{ all: true }],
            }) || null;
            return this._project;
        }
    }

    get downloadUrlNoBase(): NonAttribute<string> {
        return `${EnvConfig.server.fileRoute}/${this.projectId}/${this.id}/${this.zipFileName}`;
    }
    
    get downloadUrl(): NonAttribute<string> {
        return new URL(this.downloadUrlNoBase, EnvConfig.server.backendUrl).href;
    }

    get versionFolderPath(): NonAttribute<string> {
        return path.join(EnvConfig.uploadsPath, `${this.projectId}`, `${this.id}`);
    }

    get zipFilePath(): NonAttribute<string> {
        return path.join(this.versionFolderPath, `${this.zipFileName}`);
    }

    get dllFilePath(): NonAttribute<string> {
        return path.join(this.versionFolderPath, `${this.baseFileName}.dll`);
    }

    get decompiledPath(): NonAttribute<string> {
        return path.join(this.versionFolderPath, `decompiled`, `${this.baseFileName}.dll.decompiled.cs`);
    }

    get zipFileName(): NonAttribute<string> {
        return `${this.baseFileName}.zip`;
    }

    get manifestName(): NonAttribute<string> {
        return `${this.baseFileName}_manifest.json`;
    }
    // #endregion
    // #region Validators & Hooks
    /*
    private static validatorTypeTest1: z.infer<typeof Version.validator> = ({} as Version); // validator has property asset doesn't
    private static validatorTypeTest2: VersionInfer = ({} as z.infer<typeof Version.validator>); // asset has property validator doesn't
    */

    private static readonly invalidFileNameChars = /[<>:"/\\|?*\x00-\x1F]/g;
    private static readonly invalidFileNameWin = /^(CON|PRN|AUX|NUL|COM[1-9]|LPT[1-9])(\..*)?$/i;
    private static readonly hasInvalidFileNameChars = /[<>:"/\\|?*\x00-\x1F]/;

    public static validator = z.object({
        id: z.number().int().positive(),
        projectId: z.number(),
        uploaderId: z.number(),
        semver: z.instanceof(SemVer),
        status: z.enum(VersionValidStatusesArray),
        dependencies: z.array(DependencySchema),
        platform: z.string(),
        zipHash: z.string(),
        contentHashes: z.array(ContentHashSchema),
        lastApprovedById: z.number().nullable(),
        lastUpdatedById: z.number(),
        fileSize: z.number(),
        statusHistory: z.array(statusHistorySchema),
        baseFileName: z.string().min(1).max(128)
            .refine(str => !Version.hasInvalidFileNameChars.test(str), `Invalid charecters`)
            .refine(str => !Version.invalidFileNameWin.test(str), `File name is a reserved Windows name`)
            .refine(str => str !== `.` && str !== `..` && !/[. ]$/.test(str), `File name cannot be a dot-only name or end with a dot or space`),
        nextStatusChangeTime: z.date().nullable(),
        aiUsageType: z.enum(AIUsageType),
        createdAt: z.date(),
        updatedAt: z.date(),
        deletedAt: z.date().nullable(),
    }) satisfies z.ZodType<VersionInfer>;

    public static validatorCreation = z.object({
        ...Version.validator.shape,
        id: Version.validator.shape.id.or(z.instanceof(Literal)).nullish(),
        lastApprovedById: Version.validator.shape.lastApprovedById.nullish(),
        status: Version.validator.shape.status.nullish(),
        statusHistory: Version.validator.shape.statusHistory.nullish(),
        baseFileName: Version.validator.shape.baseFileName.nullish(),
        nextStatusChangeTime: Version.validator.shape.nextStatusChangeTime.nullish(),
        createdAt: Version.validator.shape.createdAt.nullish(),
        updatedAt: Version.validator.shape.updatedAt.nullish(),
        deletedAt: Version.validator.shape.deletedAt.nullish(),
    });

    public static async validateExtended(obj: Version | VersionInfer): Promise<boolean> {
        // need to load the parent project to validate game compatibility
        let parent = null;
        if (obj instanceof Version) {
            parent = await obj.project;
        } else {
            parent = await Project.findByPk(obj.projectId);
        }
        if (!parent) {
            Logger.warn(`Could not find parent project for version validation.`);
            return false;
        }

        let parentGame = await parent.game
        if (!parentGame) {
            Logger.warn(`Could not find parent game for version validation.`);
            return false;
        }

        if (z.enum(parentGame.platforms).safeParse(obj.platform).success === false) {
            Logger.warn(`Version platform '${obj.platform}' is not valid for game '${parentGame.name}'.`);
            return false;
        }

        return true;
    }

    @AfterValidate
    private static async runValidators(version: Version) {
        if (version.isNewRecord) {
            Version.validatorCreation.parse(version);
        } else {
            Version.validator.parse(version);
        }
        let isValid = await Version.validateExtended(version);
        if (!isValid) {
            throw new Error(`Extended validation failed for Version.`);
        }
    }
    @BeforeValidate
    private static async runBeforeValidateOnFirstCreate(version: Version) {
        if (!version.isNewRecord) {
            return;
        }
        let baseFileName = `${(await version.project)?.name.replaceAll(Version.invalidFileNameChars, ``).replace(Version.invalidFileNameWin, ``)}_${version.platform}_v${version.semver.raw}`;
        baseFileName = baseFileName.replaceAll(this.invalidFileNameChars, '_');
        baseFileName = baseFileName.replace(this.invalidFileNameWin, '');
        baseFileName = baseFileName.replace(/[. ]+$/, '');
        if (baseFileName.length === 0) {
            baseFileName = 'invalid_name';
        }
        version.baseFileName = baseFileName;
    }
    // #endregion

    public static async checkIfExists(id: number): Promise<boolean> {
        return (await Version.findByPk(id, { attributes: ['id'] })) ? true : false;
    }
    // #region DuplicateChecks
    public static async checkForExistingVersion(projectId: number, semver: SemVer, excludeId?: number): Promise<boolean> {
        let whereClause: VersionWhereOptions = {
            projectId: projectId,
            semver: semver.raw,
            status: {
                [Op.or]: [Status.Verified, Status.Unverified, Status.Queue, Status.Testing],
            },
        };
        if (excludeId) {
            (whereClause as any).id = {
                [Op.ne]: excludeId,
            };
        }

        return await Version.count({
            where: whereClause,
        }) > 0;
    }
    // #endregion
    // #region Permissions
    public async canView(user: User | null | undefined, project?: Project): Promise<boolean> {
        let prj: Project | null | undefined = project;
        if (!prj) {
            prj = await this.project;
        }

        if (!prj) {
            Logger.warn(`Could not find parent project for version canView check.`);
            return false;
        }

        let prjView = await prj.canView(user);
        if (prjView) {
            if (User.getAllowedStatuses(user, `mod`, prj.gameName).includes(this.status)) {
                return true;
            }

            if (user && this.uploaderId === user.id) {
                return true;
            }

            if (prj.authors?.map(author => author.id).includes(DEFAULT_BSMG_MODDERS_USER_ID)) {
                if (user && user.checkRoles([UserPermissions.Mods_UploadUnderModders], prj.gameName)) {
                    return true;
                }
            }

            if (user) {
                if (prj.authors === undefined || prj.authors.length === 0) {
                    return await prj.$get(`authors`).then(authors => {
                        return (authors ?? []).some(author => author.id === user.id);
                    });
                } else {
                    return (prj.authors ?? []).some(author => author.id === user.id);
                }
            }
        }
        return false;
    }
    public async canEdit(user: User | null | undefined, project?: Project): Promise<boolean> {
        let prj: Project | null | undefined = project;
        if (!prj) {
            prj = await this.project;
        }
        if (!prj) {
            Logger.warn(`Could not find parent project for version canEdit check.`);
            return false;
        }

        let canEditProject = await prj.canEdit(user);
        if (!canEditProject) {
            return false;
        }

        if (!user) {
            return false;
        }

        if (this.status == Status.Verified) {
            return user.checkRoles([UserPermissions.Mods_Approval], prj.gameName);
        } else {
            return canEditProject;
        }
    }
    // #endregion
    // #region Alerts
    public async createAlert(data: {
        type: AlertType;
        header: string;
        message: string;
    }) {
        return await this.project.then(async (project) => {
            if (!project) {
                Logger.warn(`Could not find parent project for version when creating alert.`);
                return null;
            }
            return await project.createAlertForAuthors({
                type: data.type,
                header: data.header,
                message: data.message,
                versionId: this.id,
            }, true, [this.uploaderId]);
        })
    }
    // #endregion
    // #region Getters
    public async getDependencies(gameVersionId?: number): Promise<Version[]> {
        const resolvedGameVersionId = gameVersionId ?? this.supportedGameVersions[0].id;
        if (!resolvedGameVersionId) {
            Logger.warn(`No supported game versions found for dependency resolution in version id ${this.id}`);
            return [];
        }

        let deps: Version[] = [];
        for (let dep of this.dependencies) {
            let project = await Project.findByPk(dep.pId);
            if (!project) {
                Logger.warn(`Could not find project for dependency with id ${dep.pId} in version id ${this.id}`);
                continue;
            }
            let version = await project.getLatestVersion(resolvedGameVersionId, dep.sv);
            if (!version) {
                Logger.warn(`Could not find version for dependency with project id ${dep.pId} and semver range ${dep.sv} in version id ${this.id}`);
                continue;
            }
            deps.push(version);
        }
        return deps;
    }
    // #endregion
    // #region Setters
    public async setStatus(newStatus: VersionValidStatuses, user: User, reason: string, shouldAlert = true, shouldSendWebhooks = true): Promise<this> {
        let previousStatus = this.status;
        this.status = newStatus;

        let hasBeenVerifiedBefore = this.statusHistory.some(entry => entry.status === Status.Verified);
        let hasBeenUnverifiedBefore = this.statusHistory.some(entry => entry.status === Status.Unverified);

        this.statusHistory = [...this.statusHistory, {
            status: newStatus,
            reason: reason,
            userId: user.id,
            timestamp: new Date().toISOString(),
        }];

        if (newStatus === Status.Verified) {
            this.lastApprovedById = user.id;
        }

        
        if (newStatus === Status.Testing) {
            // set next status change time for verified status
            this.nextStatusChangeTime = new Date(new Date(Date.now() + EnvConfig.gaf.verifiedTestingAutomaticTime).setHours(0, 0, 0, 0));
        } else if (newStatus === Status.NonDefault_Testing) {
            // set next status change time for testing status
            this.nextStatusChangeTime = new Date(new Date(Date.now() + EnvConfig.gaf.oldTestingToVerifiedAutomaticTime).setHours(0, 0, 0, 0));
        } else if (newStatus === Status.Queue && this.supportedGameVersions.every(v => !v.isDeprecated)) {
            // set next status change time for queue if no default game version is present
            this.nextStatusChangeTime = new Date(new Date(Date.now() + EnvConfig.gaf.nonDefaultQueueToTestingAutomaticTime).setHours(0, 0, 0, 0));
        } else {
            this.nextStatusChangeTime = null;
        }

        await this.save().then(() => {
            Logger.info(`Version id ${this.id} status changed from ${previousStatus} to ${newStatus} by user id ${user.id} for reason: ${reason}`);
        }).catch((err) => {
            Logger.error(`Error updating version status for version id ${this.id} from ${previousStatus} to ${newStatus} by user id ${user.id} for reason: ${reason}: ${err}`);
            throw err;
        });

        // alerts & webhooks
        let isFirstVerification = previousStatus !== Status.Verified && newStatus === Status.Verified && !(hasBeenVerifiedBefore);
        let isFirstUnverification = previousStatus !== Status.Unverified && newStatus === Status.Unverified && !(hasBeenVerifiedBefore || hasBeenUnverifiedBefore);
        let wasPlacedInTesting = previousStatus !== Status.Testing && newStatus === Status.Testing;
        let wasPlacedInQueue = previousStatus !== Status.Queue && newStatus === Status.Queue;
        let wasVerificationRemoved = previousStatus === Status.Verified && newStatus !== Status.Verified;
        let wasRemoved = previousStatus !== Status.Removed && newStatus === Status.Removed;

        let gameName = (await this.project)?.gameName || `unknown`;
        if (shouldSendWebhooks) {
            let internalEmbedPayload = WebhookPayloadGenerator.generateInternalStatusUpdateEmbedPayload(this, user, previousStatus, newStatus, reason);
            let externalEmbedPayload = WebhookPayloadGenerator.generateNewlyVerifiedThingEmbedPayload(this, user);
            Webhooks.sendWebhookLog(gameName, WebhookLogType.Text_StatusUpdate, false, WebhookPayloadGenerator.generateStatusPayload(this, user, previousStatus, newStatus, reason));
            Webhooks.sendWebhookLog(gameName, WebhookLogType.StatusUpdate, false, internalEmbedPayload);

            if (isFirstVerification) {
                Webhooks.sendWebhookLog(gameName, WebhookLogType.FirstVerificationVersion, false, externalEmbedPayload);
            } else if (isFirstUnverification) {
                Webhooks.sendWebhookLog(gameName, WebhookLogType.FirstUnverificationVersion, false, externalEmbedPayload);
            } else if (wasPlacedInTesting) {
                Webhooks.sendWebhookLog(gameName, WebhookLogType.AddedToTestingVersion, false, internalEmbedPayload);
            } else if (wasPlacedInQueue) {
                Webhooks.sendWebhookLog(gameName, WebhookLogType.AddedToQueueVersion, false, internalEmbedPayload);
            }
        }
        if (shouldAlert) {
            let thingName = `${(await this.project)?.name} v${this.semver.raw}`;
            if (isFirstVerification) {
                await this.createAlert({
                    type: AlertType.ThingGood,
                    ...AlertTemplates.setFirstApproval(`version`, thingName, true),
                });
            } else if (isFirstUnverification) {
                await this.createAlert({
                    type: AlertType.ThingGood,
                    ...AlertTemplates.setFirstApproval(`version`, thingName, false),
                });
                // order is specific here to trigger correct alerts
            } else if (wasRemoved) {
                await this.createAlert({
                    type: AlertType.ThingBad,
                    ...AlertTemplates.verifiedRevoked(`version`, thingName, newStatus),
                });
            } else if (wasVerificationRemoved) {
                await this.createAlert({
                    type: AlertType.ThingBad,
                    ...AlertTemplates.verifiedRevoked(`version`, thingName, newStatus),
                });
            } else {
                await this.createAlert({
                    type: AlertType.ThingInfo,
                    ...AlertTemplates.statusChange(`version`, thingName, newStatus),
                });
            }
        }
        return this;
    }

    public async updateVersion(data: VersionAllowedEdit, user: User): Promise<this> {
        if (data.semver) {
            this.semver = data.semver;
        }
        if (data.supportedGameVersionIds) {
            let currentVersionGameVersions = await this.$get(`supportedGameVersions`);
            if (!currentVersionGameVersions) {
                throw new Error(`Current supported game versions not found for version id ${this.id} when trying to update supported game versions.`);
            }
            let desiredGameVersions = await GameVersion.findAll({
                where: {
                    id: data.supportedGameVersionIds,
                }
            });
            if (desiredGameVersions.length !== data.supportedGameVersionIds.length) {
                throw new Error(`Invalid supportedGameVersion Ids provied. Some GameVersions not found.`);
            }
            await this.$set(`supportedGameVersions`, desiredGameVersions);
        }
        if (data.dependencies) {
            this.dependencies = data.dependencies;
        }
        if (this.status === Status.Queue && this.supportedGameVersions.every(v => v.isDeprecated)) {
            this.nextStatusChangeTime = new Date(new Date(Date.now() + EnvConfig.gaf.nonDefaultQueueToTestingAutomaticTime).setHours(0, 0, 0, 0));
        } else {
            this.nextStatusChangeTime = null;
        }
        this.lastUpdatedById = user.id;
        await this.save();
        // todo: clean this
        Logger.info(`Version ${this.id} updated by user ${user.id}. ${JSON.stringify(data)}`);
        Webhooks.sendWebhookLog((await this.project)?.gameName || `unknown`, WebhookLogType.Text_Edited, false, WebhookPayloadGenerator.generateEditedThingPayload(this, user, this.projectId));
        return this;
    }
    // #endregion
    // #region Decompiler
    public async pullDllOutOfZip(): Promise<boolean> {
        let zipFile = fs.readFileSync(this.zipFilePath);
        let zip = await JSZip.loadAsync(zipFile);
        let zipDllFile: JSZip.JSZipObject | null = null;
        let foundOneAlready = false;
        try {
            zip.folder(`Plugins`)?.forEach((relativePath, file) => {
                if (relativePath.endsWith(`.dll`)) {
                    if (foundOneAlready) {
                        throw new Error(`Multiple dll files found in zip for version id ${this.id}`);
                    }
                    foundOneAlready = true;
                    zipDllFile = file;
                }
            });
            if (!zipDllFile) {
                zip.folder(`Plugins`)?.forEach((relativePath, file) => {
                    if (relativePath.endsWith(`.dll`)) {
                        if (foundOneAlready) {
                            throw new Error(`Multiple dll files found in zip for version id ${this.id}`);
                        }
                        foundOneAlready = true;
                        zipDllFile = file;
                    }
                });
                if (!zipDllFile) {
                    throw new Error(`Could not find dll file in zip for version id ${this.id}`);
                }
            }
        } catch (error) {
            throw new Error(`Failed to read zip file for version id ${this.id}: ${(error as Error).message}`);
        }
        if (!zipDllFile) {
            return false;
        }
        let dllData = await (zipDllFile as JSZip.JSZipObject).async(`nodebuffer`);
        let dllFilePath = this.dllFilePath;
        fs.writeFileSync(dllFilePath, dllData);
        return true;
    }

    public async doesDecompiledVersionExist(): Promise<boolean> {
        return fs.existsSync(this.decompiledPath);
    }

    public async dotnetDecompile() {
        let startTime = Date.now();
        if (await this.doesDecompiledVersionExist()) {
            Logger.info(`Decomp already exists for version id ${this.id}, skipping decomp.`);
            return;
        }
        // get dll out of zip
        Logger.debug(`Starting decomp for version id ${this.id}. Extracting dll from zip...`);
        let dllExtracted = await this.pullDllOutOfZip();
        if (!dllExtracted) {
            throw new Error(`Could not extract dll from zip for version id ${this.id}`);
        }
        let dllFilePath = this.dllFilePath;

        // decompile dll with difflux
        Logger.debug(`Decompiling dll for version id ${this.id} at path ${dllFilePath} (prep ${startTime - Date.now()}ms)...`);
        await decompile({ assemblyPath: dllFilePath }, path.join(this.versionFolderPath, `decompiled`));
        Logger.info(`Decompilation completed for version id ${this.id}. Decompiled files saved to ${path.join(this.versionFolderPath, `decompiled`)}. Total Time: ${(Date.now() - startTime) / 1000}s`);

        fs.unlinkSync(dllFilePath); // delete dll after decompilation

        // check decompiled files exist
        if (!await this.doesDecompiledVersionExist()) {
            // if not, check if file was named something unexpected
            let files = fs.readdirSync(path.join(this.versionFolderPath, `decompiled`))
            if (files.length === 0) {
                throw new Error(`No decompiled files found for version id ${this.id}`);
            }

            if (files.length === 1 && files[0].endsWith(`.decompiled.cs`)) {
                Logger.warn(`Decompiled file found with unexpected name: ${files[0]}. Renaming file...`);
                fs.renameSync(path.join(this.versionFolderPath, `decompiled`, files[0]), this.decompiledPath);
            }

            if (files.length > 1) {
                throw new Error(`Multiple decompiled files found for version id ${this.id}`);
            }
        }
    }

    public async pullManifestOutOfZip(): Promise<boolean> {
        const zipFile = fs.readFileSync(this.zipFilePath);
        let manifest = await getManifestFromZip(zipFile);
        if (!manifest) {
            return false;
        }

        fs.writeFileSync(path.join(this.versionFolderPath, `manifest.json`), JSON.stringify(manifest, null, 2));

        return true;
    }
    // #endregion
    // #region Reports
    public async report(reportedBy: User, reason: string): Promise<ThingRequest> {
        let project = await this.project;
        if (!project) {
            throw new Error(`Project not found for version id ${this.id}`);
        }
        let existingRequests = await ThingRequest.findAll({
            where: {
                requesterId: reportedBy.id,
                refrencedId: this.id,
                requestType: RequestType.Version_Report,
                refrencedGameName: project.gameName
            }
        });

        if (existingRequests.length > 0) {
            Logger.log(`User ${reportedBy.id} attempted to report version ${this.id} but a report already exists.`);
            return existingRequests[0];
        }

        Logger.log(`Creating report request for version ${this.id} by user ${reportedBy.id} for reason: ${reason}`);
        return await ThingRequest.create({
            refrencedId: this.id,
            requesterId: reportedBy.id,
            requestType: RequestType.Version_Report,
            requestResponseBy: null,
            refrencedGameName: project.gameName,
            messages: [{
                userId: reportedBy.id,
                message: reason,
                timestamp: new Date().toISOString(),
            }],
        }).then(async (request) => {
            Webhooks.sendWebhookLog(project.gameName, WebhookLogType.NewReport, false, WebhookPayloadGenerator.generateNewReportEmbedPayload(request, this, reportedBy, reason));
            return request;
        }).catch(err => {
            Logger.error(`Failed to create report request for version ${this.id} by user ${reportedBy.id}: ${err}`);
            throw err;
        });
    }
    // #endregion
    // #region Automatic Status Change
    public static async handleAllStatusUpdates(): Promise<void> {
        let systemUser = await User.findByPk(5);
        if (!systemUser) {
            throw new Error(`System user not found for automatic status updates.`);
        }
        Version.findAll({
            where: {
                status: [Status.Queue, Status.Testing, Status.NonDefault_Testing]
            },
            include: [GameVersion]
        }).then(async (versions) => {
            for (const version of versions) {
                if (version.nextStatusChangeTime && version.nextStatusChangeTime <= new Date()) {
                    await version.handleStatusUpdate(systemUser);
                }
            }
        });
    }

    private async handleStatusUpdate(systemUser: User): Promise<void> {
        let hasDeprecatedVersion = this.supportedGameVersions.some((gv) => gv.isDeprecated);
        let newStatus = Status.Queue;

        if (this.status == Status.Queue) {
            if (hasDeprecatedVersion) {
                newStatus = Status.NonDefault_Testing;
            } else {
                return;
            }
        } else if (this.status == Status.NonDefault_Testing) {
            newStatus = Status.Unverified;
        } else if (this.status == Status.Testing) {
            newStatus = Status.Verified;
        }

        if (newStatus !== this.status) {
            await this.setStatus(newStatus, systemUser, `Automatic Status Change`);
        }
    }
    // #endregion
    // #region ToAPI
    public async toApiV3(): Promise<VersionApiV3> {
        if (!this.supportedGameVersions) {
            throw new Error(`Supported game versions not loaded for version id ${this.id}`);
        }
        let versions = this.supportedGameVersions.sort((a, b) => GameVersion.compare(b, a)).map((gv) => gv.toApiV3());

        const semverFull = this.semver.build.length ? `${this.semver.version}+${this.semver.build.join('.')}` : this.semver.version;

        return {
            id: this.id,
            projectId: this.projectId,
            uploaderId: this.uploaderId,
            semver: semverFull,
            platform: this.platform,
            supportedGameVersions: versions,
            status: this.status,
            dependencies: this.dependencies,
            fileSize: this.fileSize,
            zipHash: this.zipHash,
            contentHashes: this.contentHashes,
            statusHistory: this.statusHistory,
            baseFileName: this.baseFileName,
            downloadUrl: this.downloadUrl,
            nextStatusChangeTime: this.nextStatusChangeTime ? this.nextStatusChangeTime.toISOString() : null,
            createdAt: this.createdAt,
            updatedAt: this.updatedAt
        };
    }

    public async toApiV2(dependencies: number[]): Promise<ModVersionsApiv2> {
        if (!this.supportedGameVersions) {
            throw new Error(`Supported game versions not loaded for version id ${this.id}`);
        }

        let uploader = await this.uploader;
        if (!uploader) {
            throw new Error(`Uploader not found for Version id ${this.id}`);
        }

        let translatedStatus: ModVersionsApiv2[`status`] = Status.Private;
        switch (this.status) {
            case Status.Queue:
            case Status.Testing:
            case Status.NonDefault_Testing:
                translatedStatus = `pending`;
                break;
            default:
                translatedStatus = this.status;
        }

        let translatedPlatform: ModVersionsApiv2[`platform`] = this.platform;
        if (this.platform === `universal`) {
            translatedPlatform = `universalpc`;
        } else if (this.platform === `oculus`) {
            translatedPlatform = `oculusquest`;
        } else if (this.platform === `steam`) {
            translatedPlatform = `steam`;
        }

        const semverFull = this.semver.build.length ? `${this.semver.version}+${this.semver.build.join('.')}` : this.semver.version;

        return {
            id: this.id,
            modId: this.projectId,
            modVersion: semverFull,
            author: uploader.toApiV2(),
            platform: translatedPlatform,
            zipHash: this.zipHash,
            contentHashes: this.contentHashes,
            status: translatedStatus,
            // fix this later
            dependencies: dependencies,
            supportedGameVersions: this.supportedGameVersions.map((gv) => gv.toApiV2()),
            downloadCount: 0, // to be implemented later
            statusHistory: this.statusHistory.map((entry) => ({
                status: entry.status,
                reason: entry.reason,
                userId: entry.userId,
                setAt: new Date(entry.timestamp),
            })),
            lastUpdatedById: this.lastUpdatedById,
            lastApprovedById: this.lastApprovedById,
            fileSize: this.fileSize,
            createdAt: this.createdAt,
            updatedAt: this.updatedAt
        };
    }

    public async toApiV1(project: Project, gameVersion: GameVersion, doResolution: boolean = true): Promise<ModApiV1> {
        let dependencyPromises = this.dependencies.map(async (dep) => {
            let depProject = await Project.findByPk(dep.pId);
            if (!depProject) {
                throw new Error(`Could not find project for dependency with id ${dep.pId}`);
            }
            let depVersion = await depProject.getLatestVersion(gameVersion.id, dep.sv);
            if (!depVersion) {
                throw new Error(`Could not find version for dependency with project id ${dep.pId} and semver range ${dep.sv}`);
            }
            if (doResolution) {
                return depVersion.toApiV1(depProject, gameVersion, false);
            } else {
                return depVersion.id.toString();
            }
        });

        let uploader = doResolution ? await this.uploader : null;

        let status: `approved` | `pending` | `declined`;
        switch (this.status) {
            case Status.Private: // this should never happen
                status = `declined`;
                break;
            case Status.Queue:
            case Status.Testing:
            case Status.Unverified:
                status = `pending`;
                break;
            case Status.Verified:
                status = `approved`;
                break;
            case Status.Removed:
                status = `declined`;
                break;
            default:
                status = `declined`;
                break;
        }

        let dependencies = doResolution ? await Promise.all(dependencyPromises) as ModApiV1[] : await Promise.all(dependencyPromises) as string[];

        const semverFull = this.semver.build.length ? `${this.semver.version}+${this.semver.build.join('.')}` : this.semver.version;

        return {
            _id: this.id.toString(),
            name: project.name.toString(),
            version: semverFull,
            gameVersion: gameVersion.version,
            authorId: this.uploaderId.toString(),
            updatedDate: this.updatedAt.toUTCString(),
            uploadDate: this.createdAt.toUTCString(),
            author: doResolution ? {
                _id: uploader!.id.toString(),
                username: uploader!.username.toString(),
                lastLogin: uploader!.updatedAt.toString(),
            } : undefined,
            status: status,
            description: project.summary,
            link: project.gitUrl,
            category: project.category.charAt(0).toUpperCase() + project.category.slice(1),
            downloads: [{
                type: this.platform,
                url: this.downloadUrlNoBase, // modassistant expects that the api not return the full path
                hashMd5: this.contentHashes.map((hash) => {
                    return {
                        hash: hash.hash,
                        file: hash.path
                    };
                })
            }],
            dependencies: dependencies,
            required: project.category === `Core` ? true : false,
        };
    }
    // #endregion
}