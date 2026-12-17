import { anyProcedure, loggedInProcedure, router } from "../../trpc.ts";
import { getGitVersion } from "../../../shared/Tools.ts";
import { AdminRouter } from "./admin.ts";
import { User, UserPermissions } from "../../../shared/Database.ts";
import { REST, RESTGetAPICurrentUserResult } from "discord.js";
import z from "zod";

export const statusRouter = router({
    status: anyProcedure().
        meta({
            openapi: {
                method: 'GET',
                path: '/status',
                tags: ['Status'],
            }
        })
        .input(z.void())
        .output(z.object({
            message: z.string(),
        }))
        .query(() => {
            return {
                message: `Server is running`,
            };
        }),
    adminStatus: loggedInProcedure({
        hasOneOf: [
            UserPermissions.Administrative_Tasks,
            UserPermissions.Mods_Approval,
            UserPermissions.Game_Create,
            UserPermissions.Game_Edit,
            UserPermissions.Game_EditVersions,
            UserPermissions.Game_ViewExtras,
            UserPermissions.Users_Ban,
            UserPermissions.Users_EditAllRoles
        ]
    }, true).query(async ({ ctx }) => {
        let dbConnectionOK = await User.sequelize?.authenticate().then(() => `Connected`).catch(() => `Error`);
        let discordTokenUser = await new REST({ version: `10` }).setToken(process.env.DISCORD_TOKEN || ``).get(`/users/@me`).then(discordUser => {
            let user = discordUser as RESTGetAPICurrentUserResult
            return {
                id: user.id,
                username: user.username,
                global_name: user.global_name,
                discriminator: user.discriminator,
                avatar: user.avatar,
            };
        }).catch(() => {
            return undefined;
        });
        
        let nextID = await User.sequelize?.query(`SELECT last_value FROM global_id_seq`).then(([results]) => {
            // @ts-expect-error
            let lastValue = results[0].last_value;
            if (typeof lastValue !== `number`) {
                lastValue = parseInt(lastValue, 10);
            }
            return lastValue;
        }).catch(() => undefined);

        return {
            dbConnectionOK,
            serverTime: new Date().toISOString(),
            isDocker: process.env.IS_DOCKER === `true`,
            environment: process.env.NODE_ENV || `unknown`,
            version: getGitVersion(),
            discordTokenUser,
            nextID,
        };
    }),
});