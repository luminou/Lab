// Projects shown in the scene, the side list and the grimoire.
// link: an ArtStation artwork id or a full URL. hover: the animation played on hover (hover/manifest.json).
// title: name in the scene; list: shorter name in the side list; bookTitle: longer name in the grimoire.
const PROJECTS = {
  tevarua: {
    title: "Tevarua", link: "P4aWA3", hover: "LS_Hover_Clownfish", video: true,
    summary: "A team puzzle adventure in Unreal 5. My part: tech art, master materials, Blueprints and the cursed / healed island states.",
  },
  lighthouse: {
    title: "The Lighthouse", link: "wr1ZQ6", hover: "LS_Hover_Lighthouse", video: true,
    summary: "A solo narrative exploration game in Unreal 5: repair the dark lighthouse, then choose whether to relight it.",
  },
  games2d: {
    title: "2D Games", link: "0aEXGe", hover: "LS_Hover_Book_2DGames", video: true,
    summary: "Illustrations, character design, pixel art and UI for four team games.",
  },
  underwater: {
    title: "Underwater Base", link: "nJrwLE", hover: "LS_Hover_Pipes", video: true,
    summary: "A BioShock-inspired modular kit built with trim sheets for real-time level building.",
  },
  curiosity: {
    title: "Curiosity Cabinet", link: "nJxNN4", hover: "LS_Hover_SM_Bell_anubis", video: true,
    summary: "A Victorian drawing room turned cabinet of curiosities, where Anubis may have awoken.",
  },
  market: {
    title: "Desert Souk", link: "4NBey4", hover: "LS_Hover_TeaPot", video: true,
    summary: "A desert souk from Blender to Unreal 5, with flower garlands made with geometry nodes.",
  },
  pagoda: {
    title: "The Pagoda", link: "EzyKR4", hover: "LS_Hover_Lampion", video: true,
    summary: "A toon-shaded night scene in Unreal, inspired by 10th to 12th century Indonesia.",
  },
  witch: {
    title: "Witch's Workshop", bookTitle: "The Witch's Workshop", link: "2Lkgng", hover: "LS_Hover_Hat", video: true,
    summary: "A whimsical witch's lab of hand-painted props, modelled in Blender and painted in Substance Painter.",
  },
  foodtruck: {
    title: "Food Truck", bookTitle: "Hot Dog Food Truck", link: "98ZGWv", hover: "LS_Hover_FoodTruck", video: true,
    summary: "A little hot dog truck after a concept by Yana Blyzniuk, from Maya to Marmoset.",
  },
  mimic: {
    title: "Mimic Chest", link: "8B5QWE", hover: "LS_Hover_Chest", video: true,
    summary: "A mimic chest sculpted in ZBrush, painted in Substance Painter and rendered in Marmoset.",
  },
  kitchen: {
    title: "Kitchen", link: "WBNe9D", hover: "LS_Hover_Cocotte",
    summary: "A cozy kitchen modelled and rendered in Blender, with a procedural wood material.",
  },
  organic: {
    title: "Organic Materials", link: "yAQVLx", hover: "LS_Hover_SM_JarSmall2", video: true,
    summary: "Substance Designer materials: feathers, tentacles, a snake nest, and spaghetti and meatballs.",
  },
  archi: {
    title: "Architectural Materials", link: "nd4Vz6", hover: "LS_Hover_SM_JarSmall", video: true,
    summary: "Substance Designer materials: wooden floors, cobblestone, stylized limestone and roof tiles.",
  },
  chara: {
    title: "3D Characters", link: "DL0kWn", hover: "LS_Hover_Cat", video: true,
    summary: "A witch and a tiger sculpted in Nomad Sculpt, and a Fall Guys costume concept sculpted in ZBrush.",
  },
  illus: {
    title: "2D Art", bookTitle: "Illustrations", link: "LaR585", hover: "LS_Hover_Book_Illustrations",
    summary: "Some of my illustrations and 2D animations.",
  },
  eye: {
    title: "Parallax Eye", list: "Eye Shader", bookTitle: "Stylized Parallax Eye", link: "2LWLGa", hover: "LS_Hover_Eye", video: true,
    summary: "One Substrate material in Unreal Engine 5.8: parallax iris depth with no height map, procedural pupil, limbus and sclera.",
  },
  shoreline: {
    title: "Shoreline Shader", link: "https://luminou.github.io/Shoreline_Shader/shorelineshadersummary.html", hover: "LS_Shoreline_Video", video: true,
    summary: "A procedural toon wave shader for an anime VFX pipeline, built in Maya.",
  },
  vfx: {
    title: "Real-Time VFX", list: "VFX", bookTitle: "Real-Time VFX Collection", link: "QxaPaZ", hover: "LS_Hover_Book_VFX", video: true,
    summary: "Niagara effects in Unreal 5: shield, poof, fireworks, tornado, explosion and bonfire.",
  },
  data: {
    title: "Data Tools", bookTitle: "Scientific Data Tools", link: "https://luminou.github.io/Data_Projects/", hover: "LS_Hover_Snake",
    summary: "Python tools for scientific data analysis and visualization, from my years in research.",
  },
};

// Objects that are not projects: violet outline, listed first.
const EXTRAS = {
  grimoire: { title: "Project index", action: "All projects", hover: "LS_Hover_Grimoire", href: null },
  resume: { title: "Resume", action: "Open the resume", hover: "LS_Hover_Scroll", href: "https://luminou.github.io/Resume/en.html" },
  contact: { title: "Contact", action: "c.garoche@gmail.com", hover: "LS_Hover_Crystal", href: "mailto:c.garoche@gmail.com" },
};

// Chapters of the grimoire, also used as headings of the side list.
const CHAPTERS = [
  { id: "games", name: "Games", color: "#2f5f63", projects: ["tevarua", "lighthouse", "games2d"] },
  { id: "env", name: "3D Environment", color: "#8a6526", projects: ["underwater", "curiosity", "market", "pagoda"] },
  { id: "dio", name: "3D Dioramas", color: "#55612f", projects: ["witch", "foodtruck", "mimic", "kitchen"] },
  { id: "tex", name: "Textures", color: "#7d4424", projects: ["organic", "archi"] },
  { id: "chars", name: "Characters", color: "#3c4a6b", projects: ["chara", "illus"] },
  { id: "tools", name: "VFX and Tools Dev", color: "#5a3d6b", projects: ["eye", "shoreline", "vfx", "data"] },
];

// Hover animations that need special timing (frames at 24 fps).
const HOVER_TIMING = {
  LS_Hover_TeaPot: { returnFrame: 24 }, // on leave, cross-fades to this frame and goes back down without reversing the pour
  LS_Hover_Book_VFX: { startFrame: 8 }, // skips the first shakes so the poof comes sooner
};

// Where a tooltip sits when the default (above the object) would hide its animation.
// at: anchor in scene pixels; "below-rest": below the outline at rest; "books": both shelf books on the same side.
const TIP_PLACEMENT = {
  underwater: { at: [1752, 615], dir: "below" },
  vfx: { at: [948, 566], dir: "center" },
  witch: "below-rest",
  market: "below-rest",
  games2d: "books",
  illus: "books",
};
