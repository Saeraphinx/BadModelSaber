import { DataTypes } from "sequelize";
import { Migration } from "../../Database.ts";

export const up: Migration = async ({ context: db }) => {
    const qi = db.sequelize.getQueryInterface();

    await qi.addColumn(`versions`, `aiUsageType`, {
        type: DataTypes.STRING,
        allowNull: false,
        defaultValue: 'none'
    });
};

export const down: Migration = async ({ context: db }) => {
    const qi = db.sequelize.getQueryInterface();
    await qi.removeColumn(`versions`, `aiUsageType`);
};