import { initTRPC, TRPCError } from '@trpc/server';
import { type CreateExpressContextOptions, createExpressMiddleware } from '@trpc/server/adapters/express';
import type { CreateWSSContextFnOptions } from '@trpc/server/adapters/ws';
import { Asset, DatabaseManager, Game, GameVersion, Project, User, UserPermissions, Version } from '../shared/Database.ts';
import { OpenApiMeta } from 'trpc-to-openapi';
import SuperJSON from 'superjson';
import { parseErrorMessage } from '../shared/Tools.ts';
import z, { ZodError } from 'zod/v4';
import { Session, SessionData } from 'express-session';
import { Keys } from '../shared/database/tables/Keys.ts';
import { EnvConfig } from '../shared/EnvConfig.ts';
import { Octokit } from '@octokit/rest';
import { TTLCache } from '@isaacs/ttlcache';
import { Logger } from '../shared/Logger.ts';


// eslint-disable-next-line quotes
declare module 'express-session' {
    export interface Session {
        userId?: number;
        oauth?: {
            redirect: string;
            state: string;
            linkUserId?: number;
        }
    }
}

// inherits from express request obj
declare module 'http' {
    interface IncomingMessage {
        session: Session & Partial<SessionData>;
        database: DatabaseManager;
    }
}

/**
 * Creates context for an incoming request
 * @see https://trpc.io/docs/v11/context
 */
export async function createContext(opts: CreateExpressContextOptions) {
    return await manualCreateContext(opts.req, opts.res);
}

const invalidTokensCache = new TTLCache<string, number>({ max: 1000, ttl: 1000 * 60 * 60 });
export async function manualCreateContext(req: CreateExpressContextOptions['req'], res: CreateExpressContextOptions['res']) {
    let userId = undefined;
    let isApiKey = false;
    if (req.session?.userId) {
        userId = req.session.userId;
    } else if (req.headers.authorization && req.headers.authorization.startsWith('Bearer github_pat_')) {
        const token = req.headers.authorization.slice(7);
        try {
            const octokit = new Octokit({ auth: token });

            if ((invalidTokensCache.get(token) ?? 0) > 2) {
                throw new Error(`Too many invalid attempts for this GitHub token`);
            }

            // https://docs.github.com/en/rest/reference/users#get-the-authenticated-user
            await octokit.rest.users.getAuthenticated().then(async (response) => {
                if (response.status !== 200 || response.data === undefined) {
                    throw new Error(`Invalid GitHub token`);
                }
                let profile = response.data;
                const user = await User.findOne({ where: { githubId: profile.id.toString() } });
                if (!user) {
                    throw new Error(`Invalid GitHub token`);
                }

                if (user.allowGithubPatSignin === false) {
                    throw new Error(`GitHub PAT sign-in is not allowed for this user`);
                }

                userId = user.id;
            });
        } catch (err) {
            invalidTokensCache.set(token ? token : `unknown`, (invalidTokensCache.get(token ? token : `unknown`) ?? 0) + 1);
            Logger.info(`GitHub token rejected: ${err}`);
            // use the errors as a way to skip invalid tokens
        }
    } else if (req.headers.authorization && req.headers.authorization.startsWith('Bearer ') && EnvConfig.server.enableApiKeys) {
        const token = req.headers.authorization.slice(7);
        userId = await Keys.checkKey(token);
        isApiKey = true;
    }

    return {
        req: req,
        res: res,
        userId: userId,
        db: req.database,
        isApiKey: isApiKey,
    };
}

export type Context = Awaited<ReturnType<typeof createContext>>;

const t = initTRPC.context<Context>().meta<OpenApiMeta>().create({
    transformer: SuperJSON,
    errorFormatter(opts) {
        const { shape, error } = opts;
        return {
            ...shape,
            data: {
                ...shape.data,
                formattedMessage: parseErrorMessage(error.cause),
                zodError: error.code === 'BAD_REQUEST' && error.cause instanceof ZodError
                    ? error.cause
                    : undefined,
            },
        };
    },
});

export const createCallerFactory = t.createCallerFactory;
export const router = t.router;
export const publicProcedure = t.procedure;

//dummy no auth procedure
function dummyNoAuth() {
    return t.procedure.use(async ({ ctx, next }) => {
        return next({
            ctx: {
                ...ctx,
                user: undefined,
            }
        });
    });
}

// dummy logged in procedure
function dummyLoggedIn() {
    return t.procedure.use(async ({ ctx, next }) => {
        return next({
            ctx: {
                ...ctx,
                user: {} as User,
            }
        });
    });
}

function dummyAnyLoggedIn() {
    return t.procedure.use(async ({ ctx, next }) => {
        return next({
            ctx: {
                ...ctx,
                user: ctx.userId ? {} as User : null,
            }
        });
    });
}

// Function overloads for better type inference
export function anyProcedure(): ReturnType<typeof dummyAnyLoggedIn> {
    return t.procedure.use(async ({ ctx, next }) => {
        if (!ctx.userId) {
            return next({
                ctx: {
                    ...ctx,
                    user: null,
                }
            });
        }

        const user = await User.findByPk(ctx.userId);
        if (!user) {
            return next({
                ctx: {
                    ...ctx,
                    user: null,
                }
            });
        } else {
            return next({
                ctx: {
                    ...ctx,
                    user: user,
                }
            });
        }
    });
}

export function notLoggedInProcedure() {
    return t.procedure.use(async ({ ctx, next }) => {
        if (ctx.userId) {
            let user = await User.findByPk(ctx.userId);
            if (user) {
                throw new TRPCError({ code: 'FORBIDDEN', message: 'You are already logged in.' });
            } else {
                return next({
                    ctx: {
                        ...ctx,
                        user: null,
                    }
                });
            }
        } else {
            return next({
                ctx: {
                    ...ctx,
                    user: null,
                }
            });
        }
    });
}

export function loggedInProcedure(roles?: UserPermissions[] | { hasAllOf?: UserPermissions[], hasOneOf?: UserPermissions[], denied?: UserPermissions[] }, anyGame = false): ReturnType<typeof dummyLoggedIn> {
    return t.procedure.use(async ({ ctx, next }) => {
        let user = await roleCheckLogic(ctx, roles, anyGame ? 'any' : undefined);
        return next({
            ctx: {
                ...ctx,
                user: user,
            }
        });
    });
}
export function anyGameProcedure() {
    return t.procedure.input(z.object({
        gameName: z.string()
    })).use(async ({ ctx, next, input }) => {
        let user = await User.findByPk(ctx.userId || undefined);
        return next({
            ctx: {
                ...ctx,
                user: user,
            }
        });
    });
}
export function gameProcedure(roles?: UserPermissions[] | { hasAllOf?: UserPermissions[], hasOneOf?: UserPermissions[], denied?: UserPermissions[] }) {
    return t.procedure.input(z.object({
        gameName: z.string()
    })).use(async ({ ctx, next, input }) => {
        let user = await roleCheckLogic(ctx, roles, input.gameName);
        let game = await Game.findByPk(input.gameName);
        if (!game) {
            throw new TRPCError({ code: 'NOT_FOUND', message: `Game with name ${input.gameName} not found.` });
        }
        return next({
            ctx: {
                ...ctx,
                user: user,
                game: game,
            }
        });
    });
}

export function loggedInProjectProcedure(roles?: UserPermissions[] | { hasAllOf?: UserPermissions[], hasOneOf?: UserPermissions[], denied?: UserPermissions[] }) {
    return t.procedure.input(z.object({
        id: z.number()
    })).use(async ({ ctx, next, input }) => {
        let project = await Project.findByPk(input.id);
        if (!project) {
            throw new TRPCError({ code: 'NOT_FOUND', message: `Project with ID ${input.id} not found.` });
        }
        let user = await roleCheckLogic(ctx, roles, project.gameName);
        return next({
            ctx: {
                ...ctx,
                user: user,
                project: project,
            }
        });
    });
}

export function loggedInVersionProcedure(roles?: UserPermissions[] | { hasAllOf?: UserPermissions[], hasOneOf?: UserPermissions[], denied?: UserPermissions[] }) {
    return t.procedure.input(z.object({
        id: z.number()
    })).use(async ({ ctx, next, input }) => {
        let version = await Version.findByPk(input.id, {
            include: [Project, GameVersion, User]
        });
        if (!version) {
            throw new TRPCError({ code: 'NOT_FOUND', message: `Version with ID ${input.id} not found.` });
        }
        let project = await version.project;
        if (!project) {
            throw new TRPCError({ code: 'NOT_FOUND', message: `Project for version with ID ${input.id} not found.` });
        }
        let user = await roleCheckLogic(ctx, roles, project.gameName);
        return next({
            ctx: {
                ...ctx,
                user: user,
                project: project,
                version: version,
            }
        });
    });
}

export function loggedInAssetProcedure(roles?: UserPermissions[] | { hasAllOf?: UserPermissions[], hasOneOf?: UserPermissions[], denied?: UserPermissions[] }) {
    return t.procedure.input(z.object({
        id: z.number()
    })).use(async ({ ctx, next, input }) => {
        let asset = await Asset.findByPk(input.id, {
            include: [User]
        });
        if (!asset) {
            throw new TRPCError({ code: 'NOT_FOUND', message: `Asset with ID ${input.id} not found.` });
        }
        let user = await roleCheckLogic(ctx, roles, asset.gameName);
        return next({
            ctx: {
                ...ctx,
                user: user,
                asset: asset,
            }
        });
    });
}

export function loggedInGameVersionProcedure(roles?: UserPermissions[] | { hasAllOf?: UserPermissions[], hasOneOf?: UserPermissions[], denied?: UserPermissions[] }) {
    return t.procedure.input(z.object({
        id: z.number()
    })).use(async ({ ctx, next, input }) => {
        let gameVersion = await GameVersion.findByPk(input.id);
        if (!gameVersion) {
            throw new TRPCError({ code: 'NOT_FOUND', message: `GameVersion with ID ${input.id} not found.` });
        }
        let user = await roleCheckLogic(ctx, roles, gameVersion.gameName);
        return next({
            ctx: {
                ...ctx,
                user: user,
                gameVersion: gameVersion,
            }
        });
    });
}

async function roleCheckLogic(ctx: Context, roles?: UserPermissions[] | { hasAllOf?: UserPermissions[], hasOneOf?: UserPermissions[], denied?: UserPermissions[] }, gameName?: string): Promise<User> {
    if (!ctx.userId) {
        throw new TRPCError({ code: 'UNAUTHORIZED', message: 'You are not logged in.' });
    }

    // Fetch user from database
    const user = await User.findByPk(ctx.userId);
    if (!user) {
        ctx.req.session.userId = undefined;
        ctx.req.session.save();
        throw new TRPCError({ code: 'UNAUTHORIZED', message: 'User not found.' });
    }

    if (roles) {
        try {
            // stupid typescript overloading
            const hasPermission = Array.isArray(roles)
                ? user.checkRoles(roles, gameName)
                : user.checkRoles(roles, gameName);

            if (hasPermission) {
                return user;
            } else {
                throw new TRPCError({ code: 'FORBIDDEN', message: 'You do not have the required permissions.' });
            };
        } catch (error) {
            if (error instanceof TRPCError) throw error;
            throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR', message: parseErrorMessage(error) });
        }
    } else {
        return user;
    }
}