-- Datos sintéticos de KAN-26 para una base QA desechable.
DO $qa$
DECLARE
    base_id integer;
    ids uuid[];
    admin_role uuid;
    member_role uuid;
    area_unit uuid;
    mass_unit uuid;
BEGIN
    IF current_database() <> 'everfield_qa' THEN
        RAISE EXCEPTION 'La fixture requiere la base desechable everfield_qa';
    END IF;

    SELECT id INTO STRICT admin_role FROM public.roles WHERE codigo = 'admin';
    SELECT id INTO STRICT member_role FROM public.roles WHERE codigo = 'miembro';

    FOREACH base_id IN ARRAY ARRAY[100, 200] LOOP
        SELECT array_agg(('00000000-0000-4000-8000-' || lpad((base_id + offset_id)::text, 12, '0'))::uuid
                         ORDER BY offset_id)
        INTO ids FROM generate_series(1, 10) AS offsets(offset_id);

        INSERT INTO public.usuarios (id, nombre_usuario, nombre_usuario_normalizado, nombre_visible)
        VALUES (ids[1], 'qa.agro.' || base_id, 'QA.AGRO.' || base_id, 'QA Agro ' || base_id)
        ON CONFLICT (id) DO NOTHING;
        INSERT INTO public.organizaciones (id, nombre, creado_por_usuario_id)
        VALUES (ids[2], 'QA Agrícola ' || base_id, ids[1])
        ON CONFLICT (id) DO NOTHING;
        INSERT INTO public.membresias_organizacion (organizacion_id, usuario_id, rol_id, fecha_activacion)
        VALUES (ids[2], ids[1], admin_role, now())
        ON CONFLICT (organizacion_id, usuario_id) DO NOTHING;

        PERFORM public.aprovisionar_unidades_estandar(ids[2]);
        SELECT id INTO STRICT area_unit FROM public.unidades_medida WHERE organizacion_id = ids[2] AND codigo = 'ha';
        SELECT id INTO STRICT mass_unit FROM public.unidades_medida WHERE organizacion_id = ids[2] AND codigo = 'kg';

        INSERT INTO public.fincas (id, organizacion_id, nombre, localidad, usuario_responsable_id, valor_area, unidad_area_id)
        VALUES (ids[3], ids[2], 'Finca QA', 'La Vega', ids[1], 5, area_unit)
        ON CONFLICT (id) DO NOTHING;
        INSERT INTO public.unidades_productivas (id, organizacion_id, finca_id, codigo, nombre, clase_unidad, tipo_unidad)
        VALUES (ids[4], ids[2], ids[3], 'parcela_qa', 'Parcela QA', 'fisica', 'parcela')
        ON CONFLICT (id) DO NOTHING;
        INSERT INTO public.cultivos (id, organizacion_id, codigo, nombre, unidad_produccion_id)
        VALUES (ids[5], ids[2], 'tomate_qa', 'Tomate QA', mass_unit)
        ON CONFLICT (id) DO NOTHING;
        INSERT INTO public.variedades_cultivo (id, organizacion_id, cultivo_id, codigo, nombre)
        VALUES (ids[6], ids[2], ids[5], 'variedad_qa', 'Variedad QA')
        ON CONFLICT (id) DO NOTHING;
        INSERT INTO public.ciclos_produccion (id, organizacion_id, codigo, nombre, usuario_estado_id)
        VALUES (ids[7], ids[2], 'ciclo_qa', 'Ciclo QA', ids[1])
        ON CONFLICT (id) DO NOTHING;
        INSERT INTO public.unidades_ciclo (id, organizacion_id, ciclo_produccion_id, unidad_productiva_id)
        VALUES (ids[8], ids[2], ids[7], ids[4])
        ON CONFLICT (id) DO NOTHING;
        INSERT INTO public.cultivos_unidad_ciclo (organizacion_id, unidad_ciclo_id, cultivo_id,
                                                variedad_cultivo_id, valor_area_asignada, unidad_area_asignada_id)
        VALUES (ids[2], ids[8], ids[5], ids[6], 2, area_unit)
        ON CONFLICT (organizacion_id, unidad_ciclo_id, cultivo_id, variedad_cultivo_id) DO NOTHING;
        INSERT INTO public.labores_campo (id, organizacion_id, unidad_ciclo_id, tipo_labor, usuario_actor_id)
        VALUES (ids[9], ids[2], ids[8], 'fertilizacion', ids[1])
        ON CONFLICT (id) DO NOTHING;
        -- Artículo sintético. Su tabla y FK llegan con la migración 3.2.
        INSERT INTO public.insumos_labor (id, organizacion_id, labor_campo_id, articulo_catalogo_id, cantidad, unidad_medida_id)
        VALUES (ids[10], ids[2], ids[9], '00000000-0000-4000-8000-000000000901', 12.5, mass_unit)
        ON CONFLICT (id) DO NOTHING;

        UPDATE public.ciclos_produccion SET estado = 'activo'
        WHERE id = ids[7] AND estado = 'planificado';
    END LOOP;

    INSERT INTO public.membresias_organizacion (organizacion_id, usuario_id, rol_id, fecha_activacion)
    VALUES ('00000000-0000-4000-8000-000000000202', '00000000-0000-4000-8000-000000000101', member_role, now())
    ON CONFLICT (organizacion_id, usuario_id) DO NOTHING;
END
$qa$;
