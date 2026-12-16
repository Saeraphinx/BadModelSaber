import { DataTypes } from "sequelize";
import { Migration } from "../../Database.ts";

export const up: Migration = async ({ context: db }) => {
    const qi = db.sequelize.getQueryInterface();

    await qi.addColumn(`game_versions`, `steamManifestId`, {
        type: DataTypes.STRING,
        allowNull: true,
        defaultValue: null
    });

    await qi.addColumn(`game_versions`, `oculusBinaryId`, {
        type: DataTypes.STRING,
        allowNull: true,
        defaultValue: null
    });

    await qi.addColumn(`game_versions`, `promoArtUrl`, {
        type: DataTypes.STRING,
        allowNull: true,
        defaultValue: null
    });

    await qi.addColumn(`game_versions`, `announcementUrl`, {
        type: DataTypes.STRING,
        allowNull: true,
        defaultValue: null
    });

    await qi.addColumn(`game_versions`, `releaseDate`, {
        type: DataTypes.DATE,
        allowNull: true,
        defaultValue: null
    });
};

export const down: Migration = async ({ context: db }) => {
    const qi = db.sequelize.getQueryInterface();
    await qi.removeColumn(`game_versions`, `steamManifestId`);
    await qi.removeColumn(`game_versions`, `oculusBinaryId`);
    await qi.removeColumn(`game_versions`, `promoArtUrl`);
    await qi.removeColumn(`game_versions`, `announcementUrl`);
    await qi.removeColumn(`game_versions`, `releaseDate`);
};