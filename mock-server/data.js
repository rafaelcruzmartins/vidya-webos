// Catálogo falso. Os campos seguem os modelos Sequelize do VIDYA
// (backend/models/*.js): Course, Section, Lecture, com os nomes exatos.
//
// Os ids são UUIDs fixos para os testes poderem referenciá-los.

export const USERS = [
  {
    id: "00000000-0000-4000-8000-000000000001",
    username: "rafael",
    password: "senha123",
    role: "admin",
    deflang: "pt",
  },
  // Senha vazia: permitida desde o VIDYA 1.5.0.
  {
    id: "00000000-0000-4000-8000-000000000002",
    username: "visita",
    password: "",
    role: "user",
    deflang: null,
  },
];

// Inscrições iniciais (modelo Enrollment, 1.5.0), da mais antiga para a mais
// recente. "Meus cursos" mostra da mais recente para a mais antiga.
export const ENROLLMENTS = [
  { UserId: "00000000-0000-4000-8000-000000000001", CourseId: "c0000000-0000-4000-8000-00000000000b" },
  { UserId: "00000000-0000-4000-8000-000000000001", CourseId: "c0000000-0000-4000-8000-00000000000a" },
];

// Arquivos de legenda (PathFile). pathId -> arquivo em media/subs.
export const PATH_FILES = {
  "p0000000-0000-4000-8000-0000000000p1": "clip-pt.vtt",
  "p0000000-0000-4000-8000-0000000000p2": "clip-en.srt",
};

const subs = [
  {
    language: "pt",
    pathId: "p0000000-0000-4000-8000-0000000000p1",
    type: "vtt",
    originalName: "01 Introducao - portuguese.vtt",
    cleanedName: "Introducao - portuguese",
  },
  {
    language: "en",
    pathId: "p0000000-0000-4000-8000-0000000000p2",
    type: "srt",
    originalName: "01 Introducao - english.srt",
    cleanedName: "Introducao - english",
  },
];

// file: clip1..3 (resolvido para h264/ ou vp9/ conforme MOCK_CODEC),
// "broken.avi" (formato que o navegador não toca) ou um não vídeo.
const L = (id, cleanedName, order, file, extra) =>
  Object.assign(
    {
      id,
      cleanedName,
      originalName: `${String(order).padStart(2, "0")} ${cleanedName}`,
      order,
      type: "video",
      duration: 12,
      subtitles: [],
      content: [],
      file,
    },
    extra,
  );

export const COURSES = [
  {
    id: "c0000000-0000-4000-8000-00000000000a",
    cleanedName: "Fundamentos de Redes",
    originalName: "Fundamentos de Redes [2023]",
    description:
      "Do modelo OSI ao roteamento: um curso introdutório para entender como os dados viajam pela rede.",
    photo: "/assets/redes.avif",
    instructors: [{ id: "i0000000-0000-4000-8000-000000000001", name: "Ana Souza" }],
    createdAt: "2026-01-10T10:00:00.000Z",
    sections: [
      {
        id: "s0000000-0000-4000-8000-0000000000a1",
        cleanedName: "Introdução",
        order: 1,
        groupName: null,
        lectures: [
          L("l0000000-0000-4000-8000-0000000000a1", "Boas-vindas", 1, "clip1", {
            subtitles: subs,
          }),
          L("l0000000-0000-4000-8000-0000000000a2", "Apostila do curso", 2, null, {
            type: "pdf",
            duration: 0,
          }),
          L("l0000000-0000-4000-8000-0000000000a3", "O modelo OSI", 3, "clip2"),
        ],
      },
      {
        id: "s0000000-0000-4000-8000-0000000000a2",
        cleanedName: "Camada de rede",
        order: 2,
        groupName: null,
        lectures: [
          L("l0000000-0000-4000-8000-0000000000a4", "Endereçamento IP", 1, "clip3"),
          L("l0000000-0000-4000-8000-0000000000a5", "Aula em AVI antigo", 2, "broken.avi"),
          L("l0000000-0000-4000-8000-0000000000a6", "Roteamento", 3, "clip1"),
        ],
      },
    ],
  },
  {
    id: "c0000000-0000-4000-8000-00000000000b",
    cleanedName: "Fotografia Noturna",
    originalName: "Fotografia Noturna",
    description: "Curso com módulos (três níveis de pasta): cada módulo agrupa seções.",
    photo: "/assets/foto.avif",
    instructors: [{ id: "i0000000-0000-4000-8000-000000000002", name: "Bruno Lima" }],
    createdAt: "2026-02-01T10:00:00.000Z",
    sections: [
      {
        id: "s0000000-0000-4000-8000-0000000000b1",
        cleanedName: "Equipamento",
        order: 1,
        groupName: "Módulo 1 - Básico",
        lectures: [
          L("l0000000-0000-4000-8000-0000000000b1", "Câmera e tripé", 1, "clip2"),
          L("l0000000-0000-4000-8000-0000000000b2", "Lentes claras", 2, "clip3"),
        ],
      },
      {
        id: "s0000000-0000-4000-8000-0000000000b2",
        cleanedName: "Exposição",
        order: 2,
        groupName: "Módulo 1 - Básico",
        lectures: [
          L("l0000000-0000-4000-8000-0000000000b3", "ISO, abertura e tempo", 1, "clip1"),
          L("l0000000-0000-4000-8000-0000000000b4", "Exercícios", 2, null, {
            type: "zip",
            duration: 0,
          }),
        ],
      },
      {
        id: "s0000000-0000-4000-8000-0000000000b3",
        cleanedName: "Via Láctea",
        order: 1,
        groupName: "Módulo 2 - Avançado",
        lectures: [
          L("l0000000-0000-4000-8000-0000000000b5", "Planejamento", 1, "clip2"),
          L("l0000000-0000-4000-8000-0000000000b6", "Empilhamento", 2, "clip3"),
        ],
      },
    ],
  },
  {
    id: "c0000000-0000-4000-8000-00000000000c",
    cleanedName: "Curso Sem Capa",
    originalName: "Curso Sem Capa",
    description: null,
    photo: null,
    instructors: [],
    createdAt: "2026-03-01T10:00:00.000Z",
    sections: [
      {
        id: "s0000000-0000-4000-8000-0000000000c1",
        cleanedName: "Única seção",
        order: 1,
        groupName: null,
        lectures: [
          L("l0000000-0000-4000-8000-0000000000c1", "Primeira aula", 1, "clip1"),
          L("l0000000-0000-4000-8000-0000000000c2", "Segunda aula", 2, "clip2"),
          L("l0000000-0000-4000-8000-0000000000c3", "Notas", 3, null, {
            type: "md",
            duration: 0,
          }),
        ],
      },
    ],
  },
];

for (const c of COURSES) {
  for (const s of c.sections) {
    s.duration = s.lectures.reduce((t, l) => t + l.duration, 0);
  }
  c.duration = c.sections.reduce((t, s) => t + s.duration, 0);
}
