/**
 * Generado por "npm run api:types" desde contracts/farm-operations.draft.yaml.
 * No editar a mano: cambia el contrato y vuelve a generar.
 */

export type paths = {
    "/organizations/{organizationId}/units-of-measure": {
        parameters: {
            query?: never;
            header?: never;
            path: {
                /** @description Identificador opaco devuelto por GET /organizations. */
                organizationId: components["parameters"]["OrganizationId"];
            };
            cookie?: never;
        };
        /** Listar las unidades de medida de la organización */
        get: operations["listUnitsOfMeasure"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/organizations/{organizationId}/farms": {
        parameters: {
            query?: never;
            header?: never;
            path: {
                /** @description Identificador opaco devuelto por GET /organizations. */
                organizationId: components["parameters"]["OrganizationId"];
            };
            cookie?: never;
        };
        /**
         * Listar las fincas visibles para el actor
         * @description Solo incluye las fincas dentro del ámbito de permisos del actor.
         */
        get: operations["listFarms"];
        put?: never;
        /** Registrar una finca (propuesta, sin interfaz en este corte) */
        post: operations["createFarm"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/organizations/{organizationId}/farms/{farmId}": {
        parameters: {
            query?: never;
            header?: never;
            path: {
                /** @description Identificador opaco devuelto por GET /organizations. */
                organizationId: components["parameters"]["OrganizationId"];
                farmId: components["parameters"]["FarmId"];
            };
            cookie?: never;
        };
        /** Consultar una finca */
        get: operations["getFarm"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/organizations/{organizationId}/farms/{farmId}/production-units": {
        parameters: {
            query?: never;
            header?: never;
            path: {
                /** @description Identificador opaco devuelto por GET /organizations. */
                organizationId: components["parameters"]["OrganizationId"];
                farmId: components["parameters"]["FarmId"];
            };
            cookie?: never;
        };
        /** Listar las unidades productivas de una finca */
        get: operations["listProductionUnits"];
        put?: never;
        /**
         * Registrar una unidad productiva (propuesta, sin interfaz en este corte)
         * @description Si se indica un padre, debe estar en la misma finca y no puede formar un ciclo en la jerarquía.
         */
        post: operations["createProductionUnit"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/organizations/{organizationId}/crops": {
        parameters: {
            query?: never;
            header?: never;
            path: {
                /** @description Identificador opaco devuelto por GET /organizations. */
                organizationId: components["parameters"]["OrganizationId"];
            };
            cookie?: never;
        };
        /** Listar el catálogo de cultivos de la organización */
        get: operations["listCrops"];
        put?: never;
        /** Registrar un cultivo (propuesta, sin interfaz en este corte) */
        post: operations["createCrop"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/organizations/{organizationId}/cycles": {
        parameters: {
            query?: never;
            header?: never;
            path: {
                /** @description Identificador opaco devuelto por GET /organizations. */
                organizationId: components["parameters"]["OrganizationId"];
            };
            cookie?: never;
        };
        /** Listar los ciclos productivos */
        get: operations["listCycles"];
        put?: never;
        /** Crear un ciclo en borrador o planificado (propuesta, sin interfaz en este corte) */
        post: operations["createCycle"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/organizations/{organizationId}/cycles/{cycleId}": {
        parameters: {
            query?: never;
            header?: never;
            path: {
                /** @description Identificador opaco devuelto por GET /organizations. */
                organizationId: components["parameters"]["OrganizationId"];
                cycleId: components["parameters"]["CycleId"];
            };
            cookie?: never;
        };
        /** Consultar un ciclo con sus unidades, cultivos y totales */
        get: operations["getCycle"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/organizations/{organizationId}/cycles/{cycleId}/status-transitions": {
        parameters: {
            query?: never;
            header?: never;
            path: {
                /** @description Identificador opaco devuelto por GET /organizations. */
                organizationId: components["parameters"]["OrganizationId"];
                cycleId: components["parameters"]["CycleId"];
            };
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Cambiar el estado de un ciclo (propuesta, sin interfaz en este corte)
         * @description Operación explícita con estado destino y motivo, según first-block-contract.md.
         *     El motivo es obligatorio para suspendido, cancelado y la reapertura cerrado → activo.
         *     Transiciones permitidas: las del trigger registrar_estado_ciclo del DDL.
         */
        post: operations["transitionCycleStatus"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/organizations/{organizationId}/field-activities": {
        parameters: {
            query?: never;
            header?: never;
            path: {
                /** @description Identificador opaco devuelto por GET /organizations. */
                organizationId: components["parameters"]["OrganizationId"];
            };
            cookie?: never;
        };
        /** Listar labores */
        get: operations["listFieldActivities"];
        put?: never;
        /**
         * Registrar una labor con insumos
         * @description Ubicación: exactamente uno de cycleUnitId o productionUnitId
         *     (unidad_ciclo_id XOR unidad_productiva_id en labores_campo).
         *     Si falta la configuración inicial (FR-007) responde 409.
         *     Simulación: una labor con insumos crea un movimiento «consumo» por insumo y
         *     rechaza con 409 insufficient-stock si un insumo no alcanza.
         */
        post: operations["createFieldActivity"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/organizations/{organizationId}/harvests": {
        parameters: {
            query?: never;
            header?: never;
            path: {
                /** @description Identificador opaco devuelto por GET /organizations. */
                organizationId: components["parameters"]["OrganizationId"];
            };
            cookie?: never;
        };
        /** Listar cosechas */
        get: operations["listHarvests"];
        put?: never;
        /**
         * Registrar y confirmar una cosecha con su clasificación
         * @description marketable + rejected + waste debe ser igual a produced (400 si no).
         *     rejectedReason y wasteReason son obligatorios cuando su cantidad es mayor que 0.
         *     Simulación: la cosecha queda confirmada y crea un movimiento «entrada_cosecha»
         *     por la parte comercializable en el artículo del cultivo (tipo_origen lote_cosecha).
         */
        post: operations["createHarvest"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/organizations/{organizationId}/inventory/items": {
        parameters: {
            query?: never;
            header?: never;
            path: {
                /** @description Identificador opaco devuelto por GET /organizations. */
                organizationId: components["parameters"]["OrganizationId"];
            };
            cookie?: never;
        };
        /** Listar existencias de productos e insumos */
        get: operations["listInventoryItems"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/organizations/{organizationId}/inventory/items/{itemId}": {
        parameters: {
            query?: never;
            header?: never;
            path: {
                /** @description Identificador opaco devuelto por GET /organizations. */
                organizationId: components["parameters"]["OrganizationId"];
                itemId: components["parameters"]["ItemId"];
            };
            cookie?: never;
        };
        /** Consultar un artículo y su saldo */
        get: operations["getInventoryItem"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/organizations/{organizationId}/inventory/items/{itemId}/movements": {
        parameters: {
            query?: never;
            header?: never;
            path: {
                /** @description Identificador opaco devuelto por GET /organizations. */
                organizationId: components["parameters"]["OrganizationId"];
                itemId: components["parameters"]["ItemId"];
            };
            cookie?: never;
        };
        /** Listar los movimientos de un artículo */
        get: operations["listInventoryMovements"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/organizations/{organizationId}/buyers": {
        parameters: {
            query?: never;
            header?: never;
            path: {
                /** @description Identificador opaco devuelto por GET /organizations. */
                organizationId: components["parameters"]["OrganizationId"];
            };
            cookie?: never;
        };
        /** Listar compradores */
        get: operations["listBuyers"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/organizations/{organizationId}/sales": {
        parameters: {
            query?: never;
            header?: never;
            path: {
                /** @description Identificador opaco devuelto por GET /organizations. */
                organizationId: components["parameters"]["OrganizationId"];
            };
            cookie?: never;
        };
        /** Listar ventas */
        get: operations["listSales"];
        put?: never;
        /**
         * Registrar y confirmar una venta simple
         * @description If-Match lleva el ETag del artículo vendido tal como se mostró el disponible.
         *     Si el saldo cambió desde entonces, responde 412 con el disponible actual.
         *     Simulación: crea un movimiento «despacho_venta» por línea (tipo_origen detalle_venta),
         *     rechaza con 409 insufficient-stock si no alcanza y deduplica por Idempotency-Key.
         */
        post: operations["createSale"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/organizations/{organizationId}/dashboard": {
        parameters: {
            query?: never;
            header?: never;
            path: {
                /** @description Identificador opaco devuelto por GET /organizations. */
                organizationId: components["parameters"]["OrganizationId"];
            };
            cookie?: never;
        };
        /**
         * Indicadores del panel de inicio
         * @description Cada indicador declara su fórmula, unidad, período y completitud. Un indicador incalculable es null con motivo.
         */
        get: operations["getDashboard"];
        put?: never;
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
        /**
         * @description Número decimal con hasta 4 decimales (numeric(18,4) del DDL).
         * @example 12.5000
         */
        Decimal: string;
        /**
         * @description estandares_medida.codigo (05_catalogos_semilla.sql).
         * @enum {string}
         */
        UnitCode: "m2" | "ha" | "tarea_do" | "kg" | "lb" | "quintal_do" | "l" | "unidad" | "saco";
        /**
         * @description estandares_medida.dimension.
         * @enum {string}
         */
        UnitDimension: "area" | "masa" | "volumen" | "conteo";
        Quantity: {
            value: components["schemas"]["Decimal"];
            unit: components["schemas"]["UnitCode"];
        };
        Money: {
            amount: components["schemas"]["Decimal"];
            /** @enum {string} */
            currency: "DOP";
        };
        /** @description Si se informa, se exigen las dos coordenadas. */
        GeoPoint: {
            latitude: number;
            longitude: number;
        };
        UnitOfMeasure: {
            code: components["schemas"]["UnitCode"];
            name: string;
            dimension: components["schemas"]["UnitDimension"];
        };
        Farm: {
            id: string;
            name: string;
            locality: string;
            responsibleUserId: string;
            /** @description Superficie aproximada (fincas.valor_area y unidad_area_id); null si no se registró. */
            area: components["schemas"]["Quantity"] | null;
            location: components["schemas"]["GeoPoint"] | null;
            active: boolean;
            productionUnitCount: number;
            activeCycleCount: number;
        };
        FarmCreateRequest: {
            name: string;
            locality: string;
            /** @description Persona con membresía activa en la organización. */
            responsibleUserId: string;
            /** @description Si se informa superficie, se exige su unidad de área. */
            area?: components["schemas"]["Quantity"];
            location?: components["schemas"]["GeoPoint"];
        };
        /**
         * @description unidades_productivas.clase_unidad.
         * @enum {string}
         */
        ProductionUnitClass: "fisica" | "logica";
        ProductionUnit: {
            id: string;
            farmId: string;
            parentUnitId: string | null;
            code: string;
            name: string;
            unitClass: components["schemas"]["ProductionUnitClass"];
            /** @description unidades_productivas.tipo_unidad (texto libre; por ejemplo parcela, lote, sector, vivero). */
            unitType: string;
            area: components["schemas"]["Quantity"] | null;
            active: boolean;
            activeCycleCount: number;
        };
        ProductionUnitCreateRequest: {
            code: string;
            name: string;
            unitClass: components["schemas"]["ProductionUnitClass"];
            unitType: string;
            parentUnitId?: string;
            area?: components["schemas"]["Quantity"];
        };
        CropVariety: {
            id: string;
            code: string;
            name: string;
        };
        Crop: {
            id: string;
            code: string;
            name: string;
            scientificName: string | null;
            productionUnit: components["schemas"]["UnitCode"];
            active: boolean;
            varieties: components["schemas"]["CropVariety"][];
        };
        CropCreateRequest: {
            code: string;
            name: string;
            scientificName?: string;
            productionUnit: components["schemas"]["UnitCode"];
        };
        /**
         * @description ciclos_produccion.estado. Etiquetas del primer bloque: en_cosecha = «Cosecha»,
         *     cerrado = «Completado»; cosechado es el estado previo al cierre.
         * @enum {string}
         */
        CycleStatus: "borrador" | "planificado" | "programado" | "activo" | "en_cosecha" | "cosechado" | "suspendido" | "cerrado" | "archivado" | "cancelado";
        CycleCropRef: {
            cropId: string;
            cropName: string;
        };
        CycleSummary: {
            id: string;
            code: string;
            name: string;
            status: components["schemas"]["CycleStatus"];
            /** Format: date */
            plannedStartDate: string | null;
            /** Format: date */
            plannedEndDate: string | null;
            /** @description Fincas obtenidas a través de las unidades del ciclo. */
            farmIds: string[];
            crops: components["schemas"]["CycleCropRef"][];
            unitCount: number;
        };
        /** @description cultivos_unidad_ciclo. */
        CycleUnitCrop: {
            cycleUnitCropId: string;
            cropId: string;
            cropName: string;
            varietyId: string | null;
            varietyName: string | null;
            allocatedArea: components["schemas"]["Quantity"] | null;
            /** @description Proporción de la unidad (0 < f ≤ 1). */
            allocatedFraction: (string & components["schemas"]["Decimal"]) | null;
            /** Format: date */
            establishmentDate: string | null;
            /** Format: date */
            expectedHarvestDate: string | null;
        };
        /** @description unidades_ciclo. */
        CycleUnit: {
            cycleUnitId: string;
            productionUnitId: string;
            productionUnitName: string;
            unitClass: components["schemas"]["ProductionUnitClass"];
            farmId: string;
            farmName: string;
            crops: components["schemas"]["CycleUnitCrop"][];
        };
        CycleTotals: {
            /** @description Total cosechado confirmado; null si no hay cosechas. */
            harvested: components["schemas"]["Quantity"] | null;
            costs: components["schemas"]["Money"] | null;
            income: components["schemas"]["Money"] | null;
            harvestCount: number;
            activityCount: number;
        };
        Cycle: {
            id: string;
            code: string;
            name: string;
            status: components["schemas"]["CycleStatus"];
            statusReason: string | null;
            /** Format: date */
            plannedStartDate: string | null;
            /** Format: date */
            plannedEndDate: string | null;
            notes: string | null;
            /** @description version_fila */
            version: number;
            units: components["schemas"]["CycleUnit"][];
            totals: components["schemas"]["CycleTotals"];
        };
        CycleCreateRequest: {
            code: string;
            name: string;
            /**
             * @default planificado
             * @enum {string}
             */
            status?: "borrador" | "planificado";
            /** Format: date */
            plannedStartDate?: string;
            /** Format: date */
            plannedEndDate?: string;
            notes?: string;
            units: {
                productionUnitId: string;
                crops: {
                    cropId: string;
                    varietyId?: string;
                    allocatedArea?: components["schemas"]["Quantity"];
                    allocatedFraction?: components["schemas"]["Decimal"];
                }[];
            }[];
        };
        CycleStatusTransitionRequest: {
            targetStatus: components["schemas"]["CycleStatus"];
            /** @description Obligatorio para suspendido, cancelado y cerrado → activo. */
            reason?: string;
        };
        /**
         * @description labores_campo.tipo_labor.
         * @enum {string}
         */
        FieldActivityType: "siembra" | "riego" | "fertilizacion" | "proteccion_cultivo" | "inspeccion" | "mantenimiento" | "cosecha" | "general";
        /**
         * @description labores_campo.estado.
         * @enum {string}
         */
        FieldActivityStatus: "planificado" | "en_progreso" | "completado" | "confirmado" | "cancelado";
        /** @description insumos_labor. */
        ActivityInput: {
            itemId: string;
            itemName: string;
            quantity: components["schemas"]["Quantity"];
        };
        FieldActivity: {
            id: string;
            activityType: components["schemas"]["FieldActivityType"];
            status: components["schemas"]["FieldActivityStatus"];
            cycleId: string | null;
            cycleUnitId: string | null;
            productionUnitId: string | null;
            /** Format: date */
            performedOn: string;
            responsibleUserId: string;
            notes: string | null;
            inputs: components["schemas"]["ActivityInput"][];
            /** Format: date-time */
            createdAt: string;
        };
        FieldActivityCreateRequest: {
            activityType: components["schemas"]["FieldActivityType"];
            /** @description Exactamente uno de cycleUnitId o productionUnitId. */
            cycleUnitId?: string;
            productionUnitId?: string;
            /** Format: date */
            performedOn: string;
            /** @description Si se omite, el responsable es el actor de la sesión. */
            responsibleUserId?: string;
            /**
             * @default completado
             * @enum {string}
             */
            status?: "completado" | "confirmado";
            notes?: string;
            inputs: {
                itemId: string;
                quantity: components["schemas"]["Decimal"];
                unit: components["schemas"]["UnitCode"];
            }[];
        };
        /**
         * @description cosechas.tipo_cosecha.
         * @enum {string}
         */
        HarvestType: "parcial" | "final";
        /**
         * @description cosechas.estado.
         * @enum {string}
         */
        HarvestStatus: "borrador" | "pendiente_aprobacion" | "confirmado" | "anulado";
        Harvest: {
            id: string;
            cycleId: string;
            cycleUnitId: string;
            harvestType: components["schemas"]["HarvestType"];
            status: components["schemas"]["HarvestStatus"];
            /** Format: date */
            harvestedOn: string;
            produced: components["schemas"]["Quantity"];
            marketable: components["schemas"]["Decimal"];
            rejected: components["schemas"]["Decimal"];
            waste: components["schemas"]["Decimal"];
            rejectedReason: string | null;
            wasteReason: string | null;
            inventoryItemId: string | null;
            /** @description Movimiento «entrada_cosecha» generado al confirmar. */
            inventoryMovementId: string | null;
            /** Format: date-time */
            createdAt: string;
        };
        HarvestCreateRequest: {
            cycleUnitId: string;
            harvestType: components["schemas"]["HarvestType"];
            /** Format: date */
            harvestedOn: string;
            unit: components["schemas"]["UnitCode"];
            produced: components["schemas"]["Decimal"];
            marketable: components["schemas"]["Decimal"];
            rejected: components["schemas"]["Decimal"];
            waste: components["schemas"]["Decimal"];
            rejectedReason?: string;
            wasteReason?: string;
        };
        /**
         * @description articulos_catalogo.tipo_articulo.
         * @enum {string}
         */
        InventoryItemType: "insumo" | "producto_agricola" | "doble_proposito";
        InventoryItem: {
            id: string;
            sku: string;
            name: string;
            itemType: components["schemas"]["InventoryItemType"];
            unit: components["schemas"]["UnitCode"];
            /** @description Saldo disponible (saldos_inventario); null si no hay saldo registrado. */
            onHand: (string & components["schemas"]["Decimal"]) | null;
            cropId: string | null;
            version: number;
        };
        /**
         * @description movimientos_inventario.tipo_movimiento.
         * @enum {string}
         */
        InventoryMovementType: "entrada" | "entrada_cosecha" | "consumo" | "despacho_venta" | "merma" | "ajuste_entrada" | "ajuste_salida" | "transferencia_entrada" | "transferencia_salida" | "devolucion_entrada" | "devolucion_salida" | "reversion";
        /**
         * @description movimientos_inventario.tipo_origen.
         * @enum {string}
         */
        InventorySourceType: "lote_cosecha" | "labor_campo" | "detalle_venta" | "recepcion_compra" | "conteo_inventario" | "transferencia" | "devolucion" | "ajuste_manual" | "reversion";
        InventoryMovement: {
            id: string;
            itemId: string;
            movementType: components["schemas"]["InventoryMovementType"];
            /** @description Cantidad positiva; el signo lo da el tipo de movimiento. */
            quantity: components["schemas"]["Decimal"];
            unit: components["schemas"]["UnitCode"];
            balanceAfter: components["schemas"]["Decimal"];
            /** Format: date-time */
            occurredAt: string;
            actorUserId: string;
            actorName: string | null;
            reason: string | null;
            sourceType: components["schemas"]["InventorySourceType"];
            sourceId: string | null;
        };
        /**
         * @description compradores.tipo_comprador.
         * @enum {string}
         */
        BuyerType: "individual" | "mayorista" | "minorista" | "cooperativa" | "agroindustria" | "exportador" | "otro";
        /**
         * @description compradores.tipo_identificacion_operativa.
         * @enum {string}
         */
        BuyerIdentificationType: "cedula" | "rnc" | "pasaporte" | "codigo_interno" | "otro";
        Buyer: {
            id: string;
            code: string;
            name: string;
            buyerType: components["schemas"]["BuyerType"];
            identificationType: (string & components["schemas"]["BuyerIdentificationType"]) | null;
            contactName: string | null;
            phone: string | null;
        };
        /**
         * @description ventas.estado.
         * @enum {string}
         */
        SaleStatus: "borrador" | "confirmado" | "cancelado";
        /**
         * @description ventas.clasificacion_documento. Comprobante interno, no es factura fiscal.
         * @enum {string}
         */
        SaleDocumentClass: "interno_no_fiscal";
        /** @description detalles_venta. */
        SaleLine: {
            itemId: string;
            itemName: string;
            quantity: components["schemas"]["Decimal"];
            unit: components["schemas"]["UnitCode"];
            unitPrice: components["schemas"]["Decimal"];
            lineTotal: components["schemas"]["Decimal"];
            inventoryMovementId: string | null;
        };
        Sale: {
            id: string;
            /** @description ventas.codigo_referencia_interna */
            code: string;
            status: components["schemas"]["SaleStatus"];
            documentClass: components["schemas"]["SaleDocumentClass"];
            /** Format: date */
            soldOn: string;
            buyerId: string;
            buyerName: string;
            lines: components["schemas"]["SaleLine"][];
            total: components["schemas"]["Money"];
            /** Format: date-time */
            createdAt: string;
        };
        SaleCreateRequest: {
            buyerId: string;
            /** Format: date */
            soldOn: string;
            lines: {
                itemId: string;
                quantity: components["schemas"]["Decimal"];
                unitPrice: components["schemas"]["Decimal"];
            }[];
        };
        /** @enum {string} */
        IndicatorKey: "production" | "onHand" | "costs" | "income" | "costPerUnit" | "partialMargin";
        /**
         * @description complete (todos los datos), partial (faltan datos, la cifra es provisional) o insufficient (no se puede calcular).
         * @enum {string}
         */
        IndicatorCompleteness: "complete" | "partial" | "insufficient";
        Indicator: {
            key: components["schemas"]["IndicatorKey"];
            /** @description null cuando completeness es insufficient. Nunca 0 para un dato faltante. */
            value: (string & components["schemas"]["Decimal"]) | null;
            /** @description Código de unidad del DDL o DOP para montos. */
            unit: string;
            /** @description Fórmula legible con los valores usados, por ejemplo "14880 ÷ 12". */
            formula: string | null;
            completeness: components["schemas"]["IndicatorCompleteness"];
            /** @description Motivo legible cuando el valor es null o parcial. */
            missingReason: string | null;
            /** @description Datos que faltan (por ejemplo harvest, sale, cost). */
            missing: string[];
        };
        Dashboard: {
            /** Format: date */
            periodStart: string | null;
            /** Format: date */
            periodEnd: string;
            activeCycle: {
                id: string;
                name: string;
                status: components["schemas"]["CycleStatus"];
                /** Format: date */
                plannedStartDate: string | null;
            } | null;
            indicators: components["schemas"]["Indicator"][];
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
        /** @description Problem Details de tipo https://everfield.app/problems/insufficient-stock (o stock-changed para 412) con el disponible actual. */
        InsufficientStockProblem: components["schemas"]["ProblemDetails"] & {
            itemId?: string;
            available?: components["schemas"]["Decimal"];
            unit?: components["schemas"]["UnitCode"];
        };
    };
    responses: {
        /** @description La solicitud requiere una sesión vigente. */
        Unauthorized: {
            headers: {
                [name: string]: unknown;
            };
            content: {
                "application/problem+json": components["schemas"]["ProblemDetails"];
            };
        };
        /** @description El actor no tiene el permiso necesario para la acción o la finca afectada. */
        Forbidden: {
            headers: {
                [name: string]: unknown;
            };
            content: {
                "application/problem+json": components["schemas"]["ProblemDetails"];
            };
        };
        /** @description La organización o el recurso no existe o está fuera del ámbito autorizado. */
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
                "application/problem+json": components["schemas"]["ProblemDetails"];
            };
        };
        /** @description Conflicto con el estado actual (por ejemplo, código duplicado). */
        Conflict: {
            headers: {
                [name: string]: unknown;
            };
            content: {
                "application/problem+json": components["schemas"]["ProblemDetails"];
            };
        };
        /** @description Existencias insuficientes o configuración inicial incompleta. */
        InsufficientStock: {
            headers: {
                [name: string]: unknown;
            };
            content: {
                "application/problem+json": components["schemas"]["InsufficientStockProblem"];
            };
        };
        /** @description El recurso cambió desde que se leyó (If-Match no coincide). */
        PreconditionFailed: {
            headers: {
                [name: string]: unknown;
            };
            content: {
                "application/problem+json": components["schemas"]["ProblemDetails"];
            };
        };
        /** @description El saldo del artículo cambió desde que se mostró el disponible. */
        StockChanged: {
            headers: {
                [name: string]: unknown;
            };
            content: {
                "application/problem+json": components["schemas"]["InsufficientStockProblem"];
            };
        };
    };
    parameters: {
        /** @description Identificador opaco devuelto por GET /organizations. */
        OrganizationId: string;
        FarmId: string;
        CycleId: string;
        ItemId: string;
        /** @description Token devuelto por GET /identity/csrf para la sesión vigente. */
        CsrfToken: string;
        /** @description UUID generado por el cliente para cada intento de registro y reutilizado en sus reintentos. */
        IdempotencyKey: string;
        /** @description ETag del recurso tal como se mostró. */
        IfMatch: string;
    };
    requestBodies: never;
    headers: {
        /** @description Ruta del recurso creado. */
        Location: string;
        /** @description Versión del recurso (derivada de version_fila). */
        ETag: string;
    };
    pathItems: never;
};
export type $defs = Record<string, never>;
export interface operations {
    listUnitsOfMeasure: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                /** @description Identificador opaco devuelto por GET /organizations. */
                organizationId: components["parameters"]["OrganizationId"];
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Unidades aprovisionadas desde estandares_medida. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["UnitOfMeasure"][];
                };
            };
            401: components["responses"]["Unauthorized"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["ScopedNotFound"];
        };
    };
    listFarms: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                /** @description Identificador opaco devuelto por GET /organizations. */
                organizationId: components["parameters"]["OrganizationId"];
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Fincas. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Farm"][];
                };
            };
            401: components["responses"]["Unauthorized"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["ScopedNotFound"];
        };
    };
    createFarm: {
        parameters: {
            query?: never;
            header: {
                /** @description Token devuelto por GET /identity/csrf para la sesión vigente. */
                "X-CSRF-Token": components["parameters"]["CsrfToken"];
                /** @description UUID generado por el cliente para cada intento de registro y reutilizado en sus reintentos. */
                "Idempotency-Key": components["parameters"]["IdempotencyKey"];
            };
            path: {
                /** @description Identificador opaco devuelto por GET /organizations. */
                organizationId: components["parameters"]["OrganizationId"];
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["FarmCreateRequest"];
            };
        };
        responses: {
            /** @description Finca creada. */
            201: {
                headers: {
                    Location: components["headers"]["Location"];
                    ETag: components["headers"]["ETag"];
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Farm"];
                };
            };
            400: components["responses"]["InvalidRequest"];
            401: components["responses"]["Unauthorized"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["ScopedNotFound"];
        };
    };
    getFarm: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                /** @description Identificador opaco devuelto por GET /organizations. */
                organizationId: components["parameters"]["OrganizationId"];
                farmId: components["parameters"]["FarmId"];
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Finca. */
            200: {
                headers: {
                    ETag: components["headers"]["ETag"];
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Farm"];
                };
            };
            401: components["responses"]["Unauthorized"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["ScopedNotFound"];
        };
    };
    listProductionUnits: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                /** @description Identificador opaco devuelto por GET /organizations. */
                organizationId: components["parameters"]["OrganizationId"];
                farmId: components["parameters"]["FarmId"];
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Unidades productivas físicas y lógicas. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ProductionUnit"][];
                };
            };
            401: components["responses"]["Unauthorized"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["ScopedNotFound"];
        };
    };
    createProductionUnit: {
        parameters: {
            query?: never;
            header: {
                /** @description Token devuelto por GET /identity/csrf para la sesión vigente. */
                "X-CSRF-Token": components["parameters"]["CsrfToken"];
                /** @description UUID generado por el cliente para cada intento de registro y reutilizado en sus reintentos. */
                "Idempotency-Key": components["parameters"]["IdempotencyKey"];
            };
            path: {
                /** @description Identificador opaco devuelto por GET /organizations. */
                organizationId: components["parameters"]["OrganizationId"];
                farmId: components["parameters"]["FarmId"];
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["ProductionUnitCreateRequest"];
            };
        };
        responses: {
            /** @description Unidad creada. */
            201: {
                headers: {
                    Location: components["headers"]["Location"];
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ProductionUnit"];
                };
            };
            400: components["responses"]["InvalidRequest"];
            401: components["responses"]["Unauthorized"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["ScopedNotFound"];
            409: components["responses"]["Conflict"];
        };
    };
    listCrops: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                /** @description Identificador opaco devuelto por GET /organizations. */
                organizationId: components["parameters"]["OrganizationId"];
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Cultivos con sus variedades. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Crop"][];
                };
            };
            401: components["responses"]["Unauthorized"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["ScopedNotFound"];
        };
    };
    createCrop: {
        parameters: {
            query?: never;
            header: {
                /** @description Token devuelto por GET /identity/csrf para la sesión vigente. */
                "X-CSRF-Token": components["parameters"]["CsrfToken"];
                /** @description UUID generado por el cliente para cada intento de registro y reutilizado en sus reintentos. */
                "Idempotency-Key": components["parameters"]["IdempotencyKey"];
            };
            path: {
                /** @description Identificador opaco devuelto por GET /organizations. */
                organizationId: components["parameters"]["OrganizationId"];
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["CropCreateRequest"];
            };
        };
        responses: {
            /** @description Cultivo creado. */
            201: {
                headers: {
                    Location: components["headers"]["Location"];
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Crop"];
                };
            };
            400: components["responses"]["InvalidRequest"];
            401: components["responses"]["Unauthorized"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["ScopedNotFound"];
            409: components["responses"]["Conflict"];
        };
    };
    listCycles: {
        parameters: {
            query?: {
                /** @description Ciclos con al menos una unidad en esta finca. */
                farmId?: string;
                status?: components["schemas"]["CycleStatus"];
            };
            header?: never;
            path: {
                /** @description Identificador opaco devuelto por GET /organizations. */
                organizationId: components["parameters"]["OrganizationId"];
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Ciclos dentro del ámbito del actor. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["CycleSummary"][];
                };
            };
            401: components["responses"]["Unauthorized"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["ScopedNotFound"];
        };
    };
    createCycle: {
        parameters: {
            query?: never;
            header: {
                /** @description Token devuelto por GET /identity/csrf para la sesión vigente. */
                "X-CSRF-Token": components["parameters"]["CsrfToken"];
                /** @description UUID generado por el cliente para cada intento de registro y reutilizado en sus reintentos. */
                "Idempotency-Key": components["parameters"]["IdempotencyKey"];
            };
            path: {
                /** @description Identificador opaco devuelto por GET /organizations. */
                organizationId: components["parameters"]["OrganizationId"];
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["CycleCreateRequest"];
            };
        };
        responses: {
            /** @description Ciclo creado. */
            201: {
                headers: {
                    Location: components["headers"]["Location"];
                    ETag: components["headers"]["ETag"];
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Cycle"];
                };
            };
            400: components["responses"]["InvalidRequest"];
            401: components["responses"]["Unauthorized"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["ScopedNotFound"];
            409: components["responses"]["Conflict"];
        };
    };
    getCycle: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                /** @description Identificador opaco devuelto por GET /organizations. */
                organizationId: components["parameters"]["OrganizationId"];
                cycleId: components["parameters"]["CycleId"];
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Ciclo. */
            200: {
                headers: {
                    ETag: components["headers"]["ETag"];
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Cycle"];
                };
            };
            401: components["responses"]["Unauthorized"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["ScopedNotFound"];
        };
    };
    transitionCycleStatus: {
        parameters: {
            query?: never;
            header: {
                /** @description Token devuelto por GET /identity/csrf para la sesión vigente. */
                "X-CSRF-Token": components["parameters"]["CsrfToken"];
                /** @description UUID generado por el cliente para cada intento de registro y reutilizado en sus reintentos. */
                "Idempotency-Key": components["parameters"]["IdempotencyKey"];
                /** @description ETag del recurso tal como se mostró. */
                "If-Match": components["parameters"]["IfMatch"];
            };
            path: {
                /** @description Identificador opaco devuelto por GET /organizations. */
                organizationId: components["parameters"]["OrganizationId"];
                cycleId: components["parameters"]["CycleId"];
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["CycleStatusTransitionRequest"];
            };
        };
        responses: {
            /** @description Ciclo con el nuevo estado. */
            200: {
                headers: {
                    ETag: components["headers"]["ETag"];
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Cycle"];
                };
            };
            400: components["responses"]["InvalidRequest"];
            401: components["responses"]["Unauthorized"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["ScopedNotFound"];
            /** @description Transición no permitida desde el estado actual. */
            409: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            412: components["responses"]["PreconditionFailed"];
        };
    };
    listFieldActivities: {
        parameters: {
            query?: {
                cycleId?: string;
            };
            header?: never;
            path: {
                /** @description Identificador opaco devuelto por GET /organizations. */
                organizationId: components["parameters"]["OrganizationId"];
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Labores, de la más reciente a la más antigua. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["FieldActivity"][];
                };
            };
            401: components["responses"]["Unauthorized"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["ScopedNotFound"];
        };
    };
    createFieldActivity: {
        parameters: {
            query?: never;
            header: {
                /** @description Token devuelto por GET /identity/csrf para la sesión vigente. */
                "X-CSRF-Token": components["parameters"]["CsrfToken"];
                /** @description UUID generado por el cliente para cada intento de registro y reutilizado en sus reintentos. */
                "Idempotency-Key": components["parameters"]["IdempotencyKey"];
            };
            path: {
                /** @description Identificador opaco devuelto por GET /organizations. */
                organizationId: components["parameters"]["OrganizationId"];
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["FieldActivityCreateRequest"];
            };
        };
        responses: {
            /** @description Labor registrada. Repetir la misma Idempotency-Key devuelve la misma labor. */
            201: {
                headers: {
                    Location: components["headers"]["Location"];
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["FieldActivity"];
                };
            };
            400: components["responses"]["InvalidRequest"];
            401: components["responses"]["Unauthorized"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["ScopedNotFound"];
            409: components["responses"]["InsufficientStock"];
        };
    };
    listHarvests: {
        parameters: {
            query?: {
                cycleId?: string;
            };
            header?: never;
            path: {
                /** @description Identificador opaco devuelto por GET /organizations. */
                organizationId: components["parameters"]["OrganizationId"];
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Cosechas, de la más reciente a la más antigua. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Harvest"][];
                };
            };
            401: components["responses"]["Unauthorized"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["ScopedNotFound"];
        };
    };
    createHarvest: {
        parameters: {
            query?: never;
            header: {
                /** @description Token devuelto por GET /identity/csrf para la sesión vigente. */
                "X-CSRF-Token": components["parameters"]["CsrfToken"];
                /** @description UUID generado por el cliente para cada intento de registro y reutilizado en sus reintentos. */
                "Idempotency-Key": components["parameters"]["IdempotencyKey"];
            };
            path: {
                /** @description Identificador opaco devuelto por GET /organizations. */
                organizationId: components["parameters"]["OrganizationId"];
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["HarvestCreateRequest"];
            };
        };
        responses: {
            /** @description Cosecha confirmada. Repetir la misma Idempotency-Key devuelve la misma cosecha. */
            201: {
                headers: {
                    Location: components["headers"]["Location"];
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Harvest"];
                };
            };
            400: components["responses"]["InvalidRequest"];
            401: components["responses"]["Unauthorized"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["ScopedNotFound"];
        };
    };
    listInventoryItems: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                /** @description Identificador opaco devuelto por GET /organizations. */
                organizationId: components["parameters"]["OrganizationId"];
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Artículos con su saldo. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["InventoryItem"][];
                };
            };
            401: components["responses"]["Unauthorized"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["ScopedNotFound"];
        };
    };
    getInventoryItem: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                /** @description Identificador opaco devuelto por GET /organizations. */
                organizationId: components["parameters"]["OrganizationId"];
                itemId: components["parameters"]["ItemId"];
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Artículo. El ETag cambia con cada movimiento del saldo. */
            200: {
                headers: {
                    ETag: components["headers"]["ETag"];
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["InventoryItem"];
                };
            };
            401: components["responses"]["Unauthorized"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["ScopedNotFound"];
        };
    };
    listInventoryMovements: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                /** @description Identificador opaco devuelto por GET /organizations. */
                organizationId: components["parameters"]["OrganizationId"];
                itemId: components["parameters"]["ItemId"];
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Movimientos, del más reciente al más antiguo. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["InventoryMovement"][];
                };
            };
            401: components["responses"]["Unauthorized"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["ScopedNotFound"];
        };
    };
    listBuyers: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                /** @description Identificador opaco devuelto por GET /organizations. */
                organizationId: components["parameters"]["OrganizationId"];
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Compradores activos. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Buyer"][];
                };
            };
            401: components["responses"]["Unauthorized"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["ScopedNotFound"];
        };
    };
    listSales: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                /** @description Identificador opaco devuelto por GET /organizations. */
                organizationId: components["parameters"]["OrganizationId"];
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Ventas, de la más reciente a la más antigua. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Sale"][];
                };
            };
            401: components["responses"]["Unauthorized"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["ScopedNotFound"];
        };
    };
    createSale: {
        parameters: {
            query?: never;
            header: {
                /** @description Token devuelto por GET /identity/csrf para la sesión vigente. */
                "X-CSRF-Token": components["parameters"]["CsrfToken"];
                /** @description UUID generado por el cliente para cada intento de registro y reutilizado en sus reintentos. */
                "Idempotency-Key": components["parameters"]["IdempotencyKey"];
                /** @description ETag del artículo vendido (GET /inventory/items/{itemId}). */
                "If-Match"?: string;
            };
            path: {
                /** @description Identificador opaco devuelto por GET /organizations. */
                organizationId: components["parameters"]["OrganizationId"];
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["SaleCreateRequest"];
            };
        };
        responses: {
            /** @description Venta confirmada. Repetir la misma Idempotency-Key devuelve la misma venta. */
            201: {
                headers: {
                    Location: components["headers"]["Location"];
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Sale"];
                };
            };
            400: components["responses"]["InvalidRequest"];
            401: components["responses"]["Unauthorized"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["ScopedNotFound"];
            409: components["responses"]["InsufficientStock"];
            412: components["responses"]["StockChanged"];
        };
    };
    getDashboard: {
        parameters: {
            query?: {
                farmId?: string;
            };
            header?: never;
            path: {
                /** @description Identificador opaco devuelto por GET /organizations. */
                organizationId: components["parameters"]["OrganizationId"];
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Panel. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Dashboard"];
                };
            };
            401: components["responses"]["Unauthorized"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["ScopedNotFound"];
        };
    };
}
