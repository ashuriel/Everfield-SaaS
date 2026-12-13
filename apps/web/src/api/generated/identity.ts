/**
 * Generado por "npm run api:types" desde ../../docs/openapi/identity-organizations.v1.yaml.
 * No editar a mano: cambia el contrato y vuelve a generar.
 */

export type paths = {
    "/identity/csrf": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Obtener un token CSRF para el estado de sesión actual */
        get: operations["getCsrfToken"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/identity/login": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Iniciar sesión */
        post: operations["login"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/identity/session": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Consultar la sesión actual */
        get: operations["getSession"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/identity/logout": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Cerrar y revocar la sesión actual */
        post: operations["logout"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/organizations": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Listar organizaciones disponibles para el usuario */
        get: operations["listOrganizations"];
        put?: never;
        /**
         * Crear una organización y su administrador inicial
         * @description Disponible en modo PostgreSQL para cuentas con permiso de creación.
         */
        post: operations["createOrganization"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/organizations/{organizationId}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Consultar la organización seleccionada y el rol propio */
        get: operations["getOrganization"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/organizations/{organizationId}/memberships": {
        parameters: {
            query?: never;
            header?: never;
            path: {
                organizationId: string;
            };
            cookie?: never;
        };
        /**
         * Listar membresías de la organización
         * @description Requiere el rol admin en esta organización. Incluye membresías desactivadas.
         */
        get: operations["listMemberships"];
        put?: never;
        /**
         * Incorporar a un usuario existente
         * @description Requiere el rol admin en esta organización. Reactiva la membresía previa si estaba desactivada.
         */
        post: operations["addMembership"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/organizations/{organizationId}/memberships/{membershipId}": {
        parameters: {
            query?: never;
            header?: never;
            path: {
                organizationId: string;
                membershipId: string;
            };
            cookie?: never;
        };
        /**
         * Consultar una membresía de la organización
         * @description Requiere el rol admin en esta organización.
         */
        get: operations["getMembership"];
        put?: never;
        post?: never;
        /**
         * Desactivar una membresía
         * @description Requiere el rol admin en esta organización. El acceso se revoca incluso para sesiones vigentes.
         */
        delete: operations["deactivateMembership"];
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/organizations/{organizationId}/memberships/{membershipId}/role": {
        parameters: {
            query?: never;
            header?: never;
            path: {
                organizationId: string;
                membershipId: string;
            };
            cookie?: never;
        };
        get?: never;
        /**
         * Cambiar el rol de una membresía activa
         * @description Requiere el rol admin en esta organización.
         */
        put: operations["changeMembershipRole"];
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
};
export type webhooks = Record<string, never>;
export type components = {
    schemas: {
        Membership: {
            id: string;
            userId: string;
            /** @enum {string} */
            role: "admin" | "member" | "farm_manager";
            active: boolean;
        };
        AddMembershipRequest: {
            /** @description Identificador de usuario existente y activo. */
            userId: string;
            role: components["schemas"]["AssignableRole"];
        };
        ChangeMembershipRoleRequest: {
            role: components["schemas"]["AssignableRole"];
        };
        /**
         * @description PostgreSQL admite admin y member. Solo la demo admite farm_manager. En PostgreSQL asignar farm_manager devuelve 400.
         * @enum {string}
         */
        AssignableRole: "admin" | "member" | "farm_manager";
        CsrfToken: {
            token: string;
        };
        LoginRequest: {
            username: string;
            /** Format: password */
            password: string;
        };
        Session: {
            userId: string;
        };
        Organization: {
            id: string;
            name: string;
            /** @enum {string} */
            role: "admin" | "member" | "farm_manager";
        };
        ProblemDetails: {
            type?: string;
            title?: string;
            status: number;
            detail?: string;
            instance?: string;
            traceId: string;
            errors?: {
                [key: string]: string[];
            };
        };
    };
    responses: {
        /** @description Conflicto con un cambio concurrente en el perfil PostgreSQL. */
        ConcurrentChange: {
            headers: {
                [name: string]: unknown;
            };
            content: {
                "application/problem+json": components["schemas"]["ProblemDetails"];
            };
        };
        /** @description La membresía vigente del solicitante no tiene permiso de administración. */
        MembershipForbidden: {
            headers: {
                [name: string]: unknown;
            };
            content: {
                "application/problem+json": components["schemas"]["ProblemDetails"];
            };
        };
        /** @description La organización o la membresía solicitada no está disponible dentro del ámbito autorizado. */
        ScopedNotFound: {
            headers: {
                [name: string]: unknown;
            };
            content: {
                "application/problem+json": components["schemas"]["ProblemDetails"];
            };
        };
        /** @description Entrada inválida o protección CSRF no satisfecha. */
        InvalidRequest: {
            headers: {
                [name: string]: unknown;
            };
            content: {
                /**
                 * @example {
                 *       "status": 400,
                 *       "detail": "A valid CSRF token is required.",
                 *       "traceId": "traza-de-ejemplo"
                 *     }
                 */
                "application/problem+json": components["schemas"]["ProblemDetails"];
            };
        };
        /** @description La solicitud requiere una sesión vigente. */
        Unauthorized: {
            headers: {
                [name: string]: unknown;
            };
            content: {
                /**
                 * @example {
                 *       "status": 401,
                 *       "title": "Unauthorized",
                 *       "traceId": "traza-de-ejemplo"
                 *     }
                 */
                "application/problem+json": components["schemas"]["ProblemDetails"];
            };
        };
    };
    parameters: {
        /** @description Token devuelto por GET /identity/csrf para el usuario actual. */
        CsrfToken: string;
    };
    requestBodies: never;
    headers: never;
    pathItems: never;
};
export type $defs = Record<string, never>;
export interface operations {
    getCsrfToken: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Token para X-CSRF-Token. El servidor establece la cookie CSRF cuando hace falta. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    /**
                     * @example {
                     *       "token": "token-opaco-de-ejemplo"
                     *     }
                     */
                    "application/json": components["schemas"]["CsrfToken"];
                };
            };
        };
    };
    login: {
        parameters: {
            query?: never;
            header: {
                /** @description Token devuelto por GET /identity/csrf para el usuario actual. */
                "X-CSRF-Token": components["parameters"]["CsrfToken"];
            };
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                /**
                 * @example {
                 *       "username": "productor.demo",
                 *       "password": "clave-de-ejemplo"
                 *     }
                 */
                "application/json": components["schemas"]["LoginRequest"];
            };
        };
        responses: {
            /** @description Sesión iniciada. El navegador recibe la cookie de sesión. */
            204: {
                headers: {
                    /** @description Cookie de sesión HttpOnly, Secure y SameSite=Lax. */
                    "Set-Cookie"?: string;
                    [name: string]: unknown;
                };
                content?: never;
            };
            400: components["responses"]["InvalidRequest"];
            /** @description Rechazo genérico por credenciales inválidas, cuenta inexistente, deshabilitada o bloqueada. */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    /**
                     * @example {
                     *       "status": 401,
                     *       "detail": "Invalid credentials.",
                     *       "traceId": "traza-de-ejemplo"
                     *     }
                     */
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Ya existe una sesión activa en este navegador. */
            409: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Límite temporal de intentos de inicio de sesión. */
            429: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
        };
    };
    getSession: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Identidad de la sesión vigente. La respuesta se devuelve con Cache-Control no-store. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    /**
                     * @example {
                     *       "userId": "user-1"
                     *     }
                     */
                    "application/json": components["schemas"]["Session"];
                };
            };
            401: components["responses"]["Unauthorized"];
        };
    };
    logout: {
        parameters: {
            query?: never;
            header: {
                /** @description Token devuelto por GET /identity/csrf para el usuario actual. */
                "X-CSRF-Token": components["parameters"]["CsrfToken"];
            };
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Sesión revocada y cookie retirada. */
            204: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            400: components["responses"]["InvalidRequest"];
            401: components["responses"]["Unauthorized"];
        };
    };
    listOrganizations: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Organizaciones activas para las cuales el usuario tiene una membresía vigente. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Organization"][];
                };
            };
            401: components["responses"]["Unauthorized"];
        };
    };
    createOrganization: {
        parameters: {
            query?: never;
            header: {
                /** @description Token devuelto por GET /identity/csrf para el usuario actual. */
                "X-CSRF-Token": components["parameters"]["CsrfToken"];
            };
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    name: string;
                };
            };
        };
        responses: {
            /** @description Organización creada con la membresía administradora del solicitante. */
            201: {
                headers: {
                    Location?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Organization"];
                };
            };
            400: components["responses"]["InvalidRequest"];
            401: components["responses"]["Unauthorized"];
            /** @description La cuenta carece del permiso de creación de organizaciones. */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            409: components["responses"]["ConcurrentChange"];
        };
    };
    getOrganization: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                /**
                 * @description Identificador opaco devuelto por el listado de organizaciones.
                 * @example org-1
                 */
                organizationId: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Organización activa con membresía vigente. La consulta conserva la sesión sin cambiar su ámbito. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    /**
                     * @example {
                     *       "id": "org-1",
                     *       "name": "Finca Los Pinos",
                     *       "role": "admin"
                     *     }
                     */
                    "application/json": components["schemas"]["Organization"];
                };
            };
            401: components["responses"]["Unauthorized"];
            /** @description La organización no existe o no está disponible para el usuario. */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    /**
                     * @example {
                     *       "status": 404,
                     *       "title": "Not Found",
                     *       "traceId": "traza-de-ejemplo"
                     *     }
                     */
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
        };
    };
    listMemberships: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                organizationId: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Membresías del ámbito autorizado. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Membership"][];
                };
            };
            401: components["responses"]["Unauthorized"];
            403: components["responses"]["MembershipForbidden"];
            404: components["responses"]["ScopedNotFound"];
        };
    };
    addMembership: {
        parameters: {
            query?: never;
            header: {
                /** @description Token devuelto por GET /identity/csrf para el usuario actual. */
                "X-CSRF-Token": components["parameters"]["CsrfToken"];
            };
            path: {
                organizationId: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["AddMembershipRequest"];
            };
        };
        responses: {
            /** @description Membresía activa registrada. */
            201: {
                headers: {
                    /** @description Ruta de la membresía creada o reactivada. */
                    Location?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Membership"];
                };
            };
            400: components["responses"]["InvalidRequest"];
            401: components["responses"]["Unauthorized"];
            403: components["responses"]["MembershipForbidden"];
            404: components["responses"]["ScopedNotFound"];
            /** @description El usuario ya tiene una membresía activa o la operación entró en conflicto con un cambio concurrente. */
            409: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
        };
    };
    getMembership: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                organizationId: string;
                membershipId: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Membresía del ámbito autorizado. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Membership"];
                };
            };
            401: components["responses"]["Unauthorized"];
            403: components["responses"]["MembershipForbidden"];
            404: components["responses"]["ScopedNotFound"];
        };
    };
    deactivateMembership: {
        parameters: {
            query?: never;
            header: {
                /** @description Token devuelto por GET /identity/csrf para el usuario actual. */
                "X-CSRF-Token": components["parameters"]["CsrfToken"];
            };
            path: {
                organizationId: string;
                membershipId: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description La membresía está desactivada. */
            204: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            400: components["responses"]["InvalidRequest"];
            401: components["responses"]["Unauthorized"];
            403: components["responses"]["MembershipForbidden"];
            404: components["responses"]["ScopedNotFound"];
            409: components["responses"]["ConcurrentChange"];
        };
    };
    changeMembershipRole: {
        parameters: {
            query?: never;
            header: {
                /** @description Token devuelto por GET /identity/csrf para el usuario actual. */
                "X-CSRF-Token": components["parameters"]["CsrfToken"];
            };
            path: {
                organizationId: string;
                membershipId: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["ChangeMembershipRoleRequest"];
            };
        };
        responses: {
            /** @description Membresía con el rol solicitado. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Membership"];
                };
            };
            400: components["responses"]["InvalidRequest"];
            401: components["responses"]["Unauthorized"];
            403: components["responses"]["MembershipForbidden"];
            404: components["responses"]["ScopedNotFound"];
            409: components["responses"]["ConcurrentChange"];
        };
    };
}
