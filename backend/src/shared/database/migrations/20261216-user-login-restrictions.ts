import { DataTypes } from "sequelize";
import { Migration } from "../../Database.ts";

export const up: Migration = async ({ context: db }) => {
    const qi = db.sequelize.getQueryInterface();

    await qi.addColumn(`users`, `allowDiscordSignin`, {
        type: DataTypes.BOOLEAN,
        allowNull: false,
        defaultValue: true
    });

    await qi.addColumn(`users`, `allowGithubSignin`, {
        type: DataTypes.BOOLEAN,
        allowNull: false,
        defaultValue: true
    });
};

export const down: Migration = async ({ context: db }) => {
    const qi = db.sequelize.getQueryInterface();
    await qi.removeColumn(`users`, `allowDiscordSignin`);
    await qi.removeColumn(`users`, `allowGithubSignin`);
};