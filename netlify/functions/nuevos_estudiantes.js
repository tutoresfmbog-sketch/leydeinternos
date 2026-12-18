const { verify, reply } = require('./_security');
const lista = require('../data/nuevos_estudiantes.json');

// Normalizar documentos
const docKey = v =>
  String(v || '')
    .replace(/[^0-9a-z]/gi, '')
    .toUpperCase();

const esFecha = v => /^\d{4}-\d{2}-\d{2}$/.test(v || '');
const lleno = v => String(v ?? '').trim() !== '';

// ==========================================
// REVISIONES - DICCIONARIO ACTUALIZADO
// ==========================================

const REVISIONES = [
  {
    clave: 'revision1',
    etiqueta: 'Revisión 1',
    corta: 'R1',
    formulario: 'revisin_1',
    campos: [
      {
        etiqueta: 'Documentos descargados',
        campo: 'descarga_paola'
      },
      {
        etiqueta: 'Estado del estudiante',
        campo: 'revision_paola'
      },
      {
        etiqueta: 'Problemas',
        campo: 'problemas_paola'
      }
    ]
  },
  {
    clave: 'revision2',
    etiqueta: 'Revisión 2',
    corta: 'R2',
    formulario: 'revisin_2',
    campos: [
      {
        etiqueta: 'Documentos descargados',
        campo: 'descarga_paola_sergio_v2'
      },
      {
        etiqueta: 'Estado del estudiante',
        campo: 'revision_paola_sergio_v2'
      },
      {
        etiqueta: 'Problemas',
        campo: 'problemas_paola_sergio_v2'
      }
    ]
  },
  {
    clave: 'revision3',
    etiqueta: 'Revisión 3',
    corta: 'R3',
    formulario: 'revisin_3',
    campos: [
      {
        etiqueta: 'Contrato',
        campo: 'contrato',
        archivo: true
      },
      {
        etiqueta: 'Firmas del contrato',
        campo: 'contrato_firmas'
      },
      {
        etiqueta: 'Certificado de matrícula',
        campo: 'certificado',
        archivo: true
      },
      {
        etiqueta: 'Certificado bancario',
        campo: 'certificaco_bancario',
        archivo: true
      },
      {
        etiqueta: 'Sobre los certificados',
        campo: 'certificados'
      },
      {
        etiqueta: 'Observaciones',
        campo: 'observaciones'
      }
    ]
  },
  {
    clave: 'sergio',
    etiqueta: 'Revisión Ingeniería',
    corta: 'Sergio',
    formulario: 'revisin_ingenieria',
    campos: [
      {
        etiqueta: 'Documentos descargados',
        campo: 'descarga_paola_sergio'
      },
      {
        etiqueta: 'Estado del estudiante',
        campo: 'revision_paola_sergio'
      },
      {
        etiqueta: 'Problemas',
        campo: 'problemas_paola_sergio'
      }
    ]
  }
].map(d => ({
  ...d,
  completo: `${d.formulario}_complete`
}));

// ==========================================
// CONSULTAR RECOLECCIÓN DE DATOS
// ==========================================

async function consultarRecoleccion() {
  const token = process.env.REDCAP_TOKEN_RECOLECCION;
  const apiUrl = process.env.REDCAP_API_URL;

  if (!token || !apiUrl) {
    throw new Error(
      'Falta configuración REDCap para Recolección'
    );
  }

  const formularios = [
    'encuesta',
    ...REVISIONES.map(d => d.formulario)
  ];

  const res = await fetch(apiUrl, {
    method: 'POST',
    body: new URLSearchParams({
      token,
      content: 'record',
      format: 'json',
      type: 'flat',
      rawOrLabel: 'label',
      exportSurveyFields: 'true',

      // Formularios del diccionario actualizado
      ...Object.fromEntries(
        formularios.map((formulario, i) => [
          `forms[${i}]`,
          formulario
        ])
      )
    }),
    signal: AbortSignal.timeout(8000)
  });

  if (!res.ok) {
    throw new Error(
      `REDCap Recolección: HTTP ${res.status}`
    );
  }

  const data = await res.json();

  if (!Array.isArray(data)) {
    throw new Error(
      'Respuesta REDCap inesperada en Recolección'
    );
  }

  // Validar que REDCap esté entregando los campos necesarios
  if (data.length > 0) {
    const requeridos = [
      'record_id',
      'documento',
      'encuesta_complete',
      ...REVISIONES.map(d => d.completo)
    ];

    const ausentes = requeridos.filter(campo =>
      !data.some(registro =>
        registro &&
        Object.prototype.hasOwnProperty.call(
          registro,
          campo
        )
      )
    );

    if (ausentes.length > 0) {
      throw new Error(
        `REDCap Recolección: campos no disponibles: ${ausentes.join(', ')}`
      );
    }
  }

  return data;
}

// ==========================================
// CONSULTAR BASE MAESTRA
// ==========================================

async function consultarMaestra() {
  try {
    const token = process.env.REDCAP_TOKEN_MAESTRA;
    const apiUrl = process.env.REDCAP_API_URL;

    if (!token || !apiUrl) {
      throw new Error(
        'Falta configuración REDCap para Maestra'
      );
    }

    const campos = [
      'numero_identificacion',
      'primer_nombre',
      'segundo_nombre',
      'primer_apellido',
      'segundo_apellido'
    ];

    const res = await fetch(apiUrl, {
      method: 'POST',
      body: new URLSearchParams({
        token,
        content: 'record',
        format: 'json',
        type: 'flat',
        rawOrLabel: 'raw',
        ...Object.fromEntries(
          campos.map((c, i) => [
            `fields[${i}]`,
            c
          ])
        )
      }),
      signal: AbortSignal.timeout(8000)
    });

    if (!res.ok) {
      throw new Error(
        `REDCap Maestra: HTTP ${res.status}`
      );
    }

    const data = await res.json();

    if (!Array.isArray(data)) {
      throw new Error(
        'Respuesta REDCap inesperada en Maestra'
      );
    }

    const mapa = new Map();

    for (const r of data) {
      const doc = docKey(r.numero_identificacion);

      if (!doc) continue;

      mapa.set(
        doc,
        [
          r.primer_nombre,
          r.segundo_nombre,
          r.primer_apellido,
          r.segundo_apellido
        ]
          .filter(lleno)
          .join(' ')
      );
    }

    return mapa;

  } catch (e) {
    console.error(
      'Error consultando la base maestra',
      { message: e.message }
    );

    return null;
  }
}

// ==========================================
// ESTADOS DE FORMULARIOS
// ==========================================

const estaCompleto = r =>
  /^(2|complete)$/i.test(
    String(r.encuesta_complete || '').trim()
  );

const formCompleto = v =>
  /^(2|complete)$/i.test(
    String(v ?? '').trim()
  );

// Registro donde la revisión está completa
function recDeRevision(def, regs, rec) {
  const candidatos = [
    rec,
    ...(regs || []).filter(r => r !== rec)
  ];

  return candidatos.find(
    r => r && formCompleto(r[def.completo])
  ) || null;
}

// Resumen de revisiones
function resumenRevisiones(regs, rec) {
  const out = {};

  for (const d of REVISIONES) {
    out[d.clave] =
      recDeRevision(d, regs, rec) !== null;
  }

  return out;
}

// Detalle de las revisiones
function detalleRevisiones(regs, rec) {
  return REVISIONES.map(d => {
    const r = recDeRevision(d, regs, rec);

    if (!r) {
      return {
        etiqueta: d.etiqueta,
        hecha: false,
        campos: []
      };
    }

    return {
      etiqueta: d.etiqueta,
      hecha: true,
      campos: d.campos.map(c => ({
        etiqueta: c.etiqueta,
        valor: c.archivo
          ? (
              lleno(r[c.campo])
                ? 'Cargado'
                : 'Sin cargar'
            )
          : (
              lleno(r[c.campo])
                ? String(r[c.campo]).trim()
                : 'Sin diligenciar'
            )
      }))
    };
  });
}

// ==========================================
// FECHAS DE ENVÍO
// ==========================================

const fechaEnvio = r => {
  const m = /^(\d{4}-\d{2}-\d{2})/.exec(
    String(r.encuesta_timestamp || '')
  );

  return m ? m[1] : null;
};

// ==========================================
// AGRUPAR REGISTROS POR DOCUMENTO
// ==========================================

function agrupar(registros) {
  const porDoc = new Map();

  for (const r of registros) {
    const doc = docKey(r.documento);

    if (!doc) continue;

    if (!porDoc.has(doc)) {
      porDoc.set(doc, []);
    }

    porDoc.get(doc).push(r);
  }

  return porDoc;
}

// ==========================================
// SELECCIONAR ESTADO DEL ESTUDIANTE
// ==========================================

// completo: completó dentro del rango
// fuera_rango: completó fuera del rango
// incompleto: existe, pero no está completo
// falta: no aparece en REDCap

function seleccionar(
  regs,
  desde,
  hasta,
  filtraFecha
) {
  if (!regs || regs.length === 0) {
    return {
      estado: 'falta',
      rec: null
    };
  }

  const completos = regs
    .filter(estaCompleto)
    .sort((a, b) =>
      (fechaEnvio(b) || '').localeCompare(
        fechaEnvio(a) || ''
      )
    );

  if (completos.length === 0) {
    return {
      estado: 'incompleto',
      rec: regs[0]
    };
  }

  const enRango = completos.filter(r => {
    if (!filtraFecha) return true;

    const f = fechaEnvio(r);

    return (
      f !== null &&
      f >= desde &&
      f <= hasta
    );
  });

  return enRango.length
    ? {
        estado: 'completo',
        rec: enRango[0]
      }
    : {
        estado: 'fuera_rango',
        rec: completos[0]
      };
}

// ==========================================
// COMPARAR ESTUDIANTES
// ==========================================

function comparar(
  estudiantes,
  registros,
  maestra,
  desde,
  hasta
) {
  const porDoc = agrupar(registros);

  const filtraFecha = registros.some(
    r => fechaEnvio(r) !== null
  );

  const vistos = new Set();
  const salida = [];

  let sinDocumento = 0;
  let repetidos = 0;

  for (const e of estudiantes) {
    const doc = docKey(e.documento);

    if (!doc) {
      sinDocumento++;
      continue;
    }

    if (vistos.has(doc)) {
      repetidos++;
      continue;
    }

    vistos.add(doc);

    const { estado, rec } = seleccionar(
      porDoc.get(doc),
      desde,
      hasta,
      filtraFecha
    );

    salida.push({
      documento: doc,
      nombre: String(e.nombre || '').trim(),
      estado,
      fecha_envio: rec
        ? fechaEnvio(rec)
        : null,
      revisiones: rec
        ? resumenRevisiones(
            porDoc.get(doc),
            rec
          )
        : {},
      en_maestra: maestra
        ? maestra.has(doc)
        : null
    });
  }

  // Estudiantes que enviaron documentos
  // sin estar en la lista de nuevos

  const inesperados = [];

  for (const [doc, regs] of porDoc) {
    if (vistos.has(doc)) continue;

    const { estado, rec } = seleccionar(
      regs,
      desde,
      hasta,
      filtraFecha
    );

    if (estado !== 'completo') continue;

    const nombre = [
      rec.nombre_1,
      rec.nombre_2,
      rec.apellido_1,
      rec.apellido_2
    ]
      .filter(lleno)
      .join(' ');

    inesperados.push({
      documento: doc,
      nombre:
        nombre ||
        (maestra && maestra.get(doc)) ||
        '',
      estado: 'completo',
      fecha_envio: fechaEnvio(rec),
      revisiones: resumenRevisiones(regs, rec),
      en_maestra: maestra
        ? maestra.has(doc)
        : null,
      motivo: !maestra
        ? 'sin_dato'
        : maestra.has(doc)
          ? 'maestra'
          : 'ninguna'
    });
  }

  return {
    maestraDisponible: maestra !== null,
    inesperados,
    estudiantes: salida,
    sinDocumento,
    repetidos,
    filtroFechaAplicado: filtraFecha,
    revisiones: REVISIONES.map(
      ({ clave, etiqueta, corta }) => ({
        clave,
        etiqueta,
        corta
      })
    )
  };
}

// ==========================================
// DETALLE DE RECOLECCIÓN DE DATOS
// ==========================================

// Los datos sensibles como dirección, teléfono
// y número de cuenta no se muestran directamente.

function detalle(rec) {
  const NO = 'Sin diligenciar';

  const val = v =>
    lleno(v) ? String(v).trim() : NO;

  const reg = v =>
    lleno(v) ? 'Registrado' : NO;

  const cargado = v =>
    lleno(v) ? 'Cargado' : NO;

  const nombre = [
    rec.nombre_1,
    rec.nombre_2,
    rec.apellido_1,
    rec.apellido_2
  ]
    .filter(lleno)
    .join(' ');

  const banco = lleno(rec.otro_banco)
    ? `${val(rec.banco)} (${String(rec.otro_banco).trim()})`
    : val(rec.banco);

  return [
    {
      etiqueta: 'Fecha de envío',
      valor: val(rec.encuesta_timestamp)
    },
    {
      etiqueta: 'Nombre completo',
      valor: val(nombre)
    },
    {
      etiqueta: 'Tipo de documento',
      valor: val(rec.tipo_documento)
    },
    {
      etiqueta: 'Correo personal',
      valor: val(rec.correo_personal)
    },
    {
      etiqueta: 'Correo UNAL',
      valor: val(rec.correo_unal)
    },
    {
      etiqueta: 'Ciudad de residencia',
      valor: val(rec.ciudad_residencia)
    },
    {
      etiqueta: 'Dirección',
      valor: reg(rec.direccion)
    },
    {
      etiqueta: 'Teléfono',
      valor: reg(rec.telefono)
    },
    {
      etiqueta: 'Lugar del rotatorio',
      valor: val(rec.rotatorio)
    },
    {
      etiqueta: 'Banco',
      valor: banco
    },
    {
      etiqueta: 'Tipo de cuenta',
      valor: val(rec.tipo_cuenta)
    },
    {
      etiqueta: 'Número de cuenta',
      valor: reg(rec.numero_cuenta)
    },
    {
      etiqueta: 'Certificado bancario',
      valor: cargado(rec.certificado_bancario)
    },
    {
      etiqueta: 'Cédula',
      valor: cargado(rec.cedula)
    },
    {
      etiqueta: 'Cláusula de datos',
      valor: val(rec.clausula_datos)
    }
  ];
}

// ==========================================
// NETLIFY FUNCTION - HANDLER
// ==========================================

exports.handler = async event => {
  if (event.httpMethod !== 'GET') {
    return reply(405, {
      error: 'Método no permitido'
    });
  }

  try {
    // Validar autenticación
    const headers = event.headers || {};

    const auth =
      headers.authorization ||
      headers.Authorization ||
      '';

    const session = verify(
      auth.replace(/^Bearer\s+/i, '')
    );

    if (!session || session.type !== 'session') {
      return reply(401, {
        error: 'Inicia sesión para consultar el tablero'
      });
    }

    const q = event.queryStringParameters || {};

    const hoy = new Intl.DateTimeFormat(
      'en-CA',
      {
        timeZone: 'America/Bogota'
      }
    ).format(new Date());

    const desde = esFecha(q.desde)
      ? q.desde
      : hoy.slice(0, 8) + '01';

    const hasta = esFecha(q.hasta)
      ? q.hasta
      : hoy;

    // Validar rango de fechas
    if (desde > hasta) {
      return reply(400, {
        error:
          'La fecha inicial no puede ser mayor que la final'
      });
    }

    // ======================================
    // CONSULTAR DETALLE DE UN ESTUDIANTE
    // ======================================

    if (q.documento) {
      const registros =
        await consultarRecoleccion();

      const doc = docKey(q.documento);

      const regsDoc =
        agrupar(registros).get(doc);

      if (
        !regsDoc &&
        !lista.some(
          e => docKey(e.documento) === doc
        )
      ) {
        return reply(404, {
          error: 'El documento no está en la lista'
        });
      }

      const filtra = registros.some(
        r => fechaEnvio(r) !== null
      );

      const { estado, rec } = seleccionar(
        regsDoc,
        desde,
        hasta,
        filtra
      );

      return reply(200, {
        estado,
        campos: rec
          ? detalle(rec)
          : [],
        revisiones: rec
          ? detalleRevisiones(regsDoc, rec)
          : []
      });
    }

    // ======================================
    // CONSULTA GENERAL DEL DASHBOARD
    // ======================================

    // Realizar ambas consultas en paralelo
    const [registros, maestra] =
      await Promise.all([
        consultarRecoleccion(),
        consultarMaestra()
      ]);

    return reply(200, {
      desde,
      hasta,
      ...comparar(
        lista,
        registros,
        maestra,
        desde,
        hasta
      )
    });

  } catch (e) {
    console.error(
      'Error en nuevos_estudiantes',
      {
        message: e.message
      }
    );

    return reply(500, {
      error:
        'No se pudo consultar la recolección de datos'
    });
  }
};