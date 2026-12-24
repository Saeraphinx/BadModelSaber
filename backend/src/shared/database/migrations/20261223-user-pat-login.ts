import { DataTypes } from "sequelize";
import { Migration } from "../../Database.ts";

export const up: Migration = async ({ context: db }) => {
    const qi = db.sequelize.getQueryInterface();

    await qi.addColumn(`users`, `allowGithubPatSignin`, {
        type: DataTypes.BOOLEAN,
        allowNull: false,
        defaultValue: false
    });
};

export const down: Migration = async ({ context: db }) => {
    const qi = db.sequelize.getQueryInterface();
    await qi.removeColumn(`users`, `allowGithubPatSignin`);
};