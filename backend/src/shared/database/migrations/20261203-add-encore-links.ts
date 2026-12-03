import { DataTypes } from "sequelize";
import { Migration } from "../../Database.ts";

export const up: Migration = async ({ context: db }) => {
    const qi = db.sequelize.getQueryInterface();

    await qi.addColumn(`projects`, `encoreRepoUrl`, {
        type: DataTypes.STRING,
        allowNull: true,
    });
};

export const down: Migration = async ({ context: db }) => {
    const qi = db.sequelize.getQueryInterface();
    await qi.removeColumn(`projects`, `encoreRepoUrl`);
};