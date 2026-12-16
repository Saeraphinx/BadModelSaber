import { InferAttributes, InferCreationAttributes, CreationOptional, NonAttribute, WhereOptions, Op } from "sequelize";
import { AllowNull, BelongsToMany, Column, CreatedAt, DataType, Default, DeletedAt, Model, Sequelize, Table, UpdatedAt } from "sequelize-typescript";
import { GameVersionApiV2, GameVersionApiV3, GameVersionApiV3_full } from "../DBExtras.ts";
import { Version } from "./Version.ts";
import { VersionGameVersion } from "./Junctions.ts";
import { coerce } from "semver";

export type GameVersionInfer = InferAttributes<GameVersion>;
export type GameVersionWhereOptions = WhereOptions<GameVersion>;
@Table({
    tableName: `game_versions`,
    modelName: `GameVersion`,
    timestamps: true,
    paranoid: true,
})
export class GameVersion extends Model<InferAttributes<GameVersion>, InferCreationAttributes<GameVersion>> {
    @Column({
        type: DataType.INTEGER,
        allowNull: false,
        primaryKey: true,
        defaultValue: Sequelize.literal(`nextval('global_id_seq')`),
    })
    declare readonly id: CreationOptional<number>;

    @AllowNull(false)
    @Column(DataType.STRING)
    declare gameName: string;

    @AllowNull(false)
    @Column(DataType.STRING)
    declare version: string; // semver-esc version (e.g. 1.29.1)

    @AllowNull(false)
    @Default(false)
    @Column(DataType.BOOLEAN)
    declare isDefault: CreationOptional<boolean>;

    @AllowNull(false)
    @Default(false)
    @Column(DataType.BOOLEAN)
    declare isDeprecated: CreationOptional<boolean>;

    @AllowNull(true)
    @Default(null)
    @Column(DataType.STRING)
    declare groupName: CreationOptional<string | null>;

    /**
     * Steam manifest ID for this game version.
     * Can be found on https://steamdb.info/depot/620981/manifests/
     */
    @AllowNull(true)
    @Default(null)
    @Column(DataType.STRING)
    declare steamManifestId: CreationOptional<string | null>;

    /**
     * Oculus binary ID for this game version.
     * Can be found on https://oculusdb.rui2015.me/id/1304877726278670
     */
    @AllowNull(true)
    @Default(null)
    @Column(DataType.STRING)
    declare oculusBinaryId: CreationOptional<string | null>;

    @AllowNull(true)
    @Default(null)
    @Column(DataType.STRING)
    declare promoArtUrl: CreationOptional<string | null>;

    @AllowNull(true)
    @Default(null)
    @Column(DataType.STRING)
    declare announcementUrl: CreationOptional<string | null>;

    @AllowNull(true)
    @Default(null)
    @Column(DataType.DATE)
    declare releaseDate: CreationOptional<Date | null>;

    @BelongsToMany(() => Version, () => VersionGameVersion)
    declare versions: NonAttribute<Version[]>;

    @CreatedAt
    declare readonly createdAt: CreationOptional<Date>;
    @UpdatedAt
    declare readonly updatedAt: CreationOptional<Date>;
    @DeletedAt
    declare readonly deletedAt: CreationOptional<Date> | null;

    public async setDefault() {
        await GameVersion.update({ isDefault: false }, {
            where: {
                gameName: this.gameName,
                id: {
                    [Op.ne]: this.id,
                },
            },
        }).then(async () => {
            this.isDefault = true;
            return await this.save();
        });
    }

    public async setGroupName(groupName: string | null) {
        this.groupName = groupName;
        return await this.save();
    }

    public static compare(a: GameVersion, b: GameVersion): number {
        if (a.gameName < b.gameName) {
            return -1;
        } else if (a.gameName > b.gameName) {
            return 1;
        } else {
            // if game names are the same, sort by version using semver
            const aSV = coerce(a.version, { loose: true });
            const bSV = coerce(b.version, { loose: true });
            if (!aSV || !bSV) {
                // if either version can't be coerced, sort by version string
                if (a.version < b.version) {
                    return -1;
                } else if (a.version > b.version) {
                    return 1;
                } else {
                    return 0;
                }
            } else {
                return aSV.compare(bSV);
            }
        }
    }

    public static compareDecending(a: GameVersion, b: GameVersion): number {
        return GameVersion.compare(b, a);
    }

    public toApiV3(): GameVersionApiV3 {
        return {
            id: this.id as number,
            gameName: this.gameName,
            version: this.version,
        };
    }

    public toApiV3_full(): GameVersionApiV3_full {
        return {
            id: this.id as number,
            gameName: this.gameName,
            version: this.version,
            isDefault: this.isDefault,
            isDeprecated: this.isDeprecated,
            groupName: this.groupName || null,
            steamManifestId: this.steamManifestId || null,
            oculusBinaryId: this.oculusBinaryId || null,
            promoArtUrl: this.promoArtUrl || null,
            announcementUrl: this.announcementUrl || null,
            releaseDate: this.releaseDate || null,
            createdAt: this.createdAt,
            updatedAt: this.updatedAt,
        };
    }

    public toApiV2(): GameVersionApiV2 {
        let gameName = this.gameName.toLowerCase();
        if (gameName === `beatsaber`) {
            gameName = `BeatSaber`;
        } else if (gameName === `chromapper`) {
            gameName = `ChroMapper`;
        }
        return {
            id: this.id,
            gameName: gameName,
            version: this.version,
            defaultVersion: this.isDefault
        };
    }
}