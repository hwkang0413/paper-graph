import { FILE_FORMAT, FILE_VERSION, type Library } from "../domain/schema.ts";

/** [식별자, 제목, 저자, 연도, arXiv 번호, 인용한 논문] */
const PAPERS: [string, string, string[], number, string | null, string[]][] = [
  ["autoencoder", "Reducing the Dimensionality of Data with Neural Networks", ["G. E. Hinton", "R. R. Salakhutdinov"], 2006, null, []],
  ["vae", "Auto-Encoding Variational Bayes", ["Diederik P. Kingma", "Max Welling"], 2013, "1312.6114", []],
  ["gan", "Generative Adversarial Nets", ["Ian J. Goodfellow", "Jean Pouget-Abadie", "Mehdi Mirza", "Bing Xu", "David Warde-Farley", "Sherjil Ozair", "Aaron Courville", "Yoshua Bengio"], 2014, "1406.2661", ["vae"]],
  ["transformer", "Attention Is All You Need", ["Ashish Vaswani", "Noam Shazeer", "Niki Parmar", "Jakob Uszkoreit", "Llion Jones", "Aidan N. Gomez", "Łukasz Kaiser", "Illia Polosukhin"], 2017, "1706.03762", []],
  ["vqvae", "Neural Discrete Representation Learning", ["Aaron van den Oord", "Oriol Vinyals", "Koray Kavukcuoglu"], 2017, "1711.00937", ["autoencoder", "vae", "gan"]],
  ["gpt3", "Language Models are Few-Shot Learners", ["Tom B. Brown", "Benjamin Mann", "Nick Ryder", "Melanie Subbiah"], 2020, "2005.14165", ["transformer"]],
  ["ddpm", "Denoising Diffusion Probabilistic Models", ["Jonathan Ho", "Ajay Jain", "Pieter Abbeel"], 2020, "2006.11239", ["vae", "gan", "transformer"]],
  ["clip", "Learning Transferable Visual Models From Natural Language Supervision", ["Alec Radford", "Jong Wook Kim", "Chris Hallacy", "Aditya Ramesh"], 2021, "2103.00020", ["transformer", "gpt3"]],
  ["ldm", "High-Resolution Image Synthesis with Latent Diffusion Models", ["Robin Rombach", "Andreas Blattmann", "Dominik Lorenz", "Patrick Esser", "Björn Ommer"], 2021, "2112.10752", ["vae", "gan", "transformer", "vqvae", "ddpm"]],
  ["instructgpt", "Training language models to follow instructions with human feedback", ["Long Ouyang", "Jeff Wu", "Xu Jiang", "Diogo Almeida"], 2022, "2203.02155", ["gpt3"]],
];

/** 딥러닝 논문 10편. 실제 인용 관계를 담고 있다. */
export const exampleLibrary: Library = {
  format: FILE_FORMAT,
  version: FILE_VERSION,
  papers: PAPERS.map(([id, title, authors, year, arxivId]) => ({
    id: `example-${id}`,
    title,
    authors,
    year,
    arxivId,
    venue: null,
    doi: null,
    abstract: null,
    memo: "",
    readStatus: "unread",
    needsReview: false,
    editedFields: [],
  })),
  references: [],
  manualCitations: PAPERS.flatMap(([id, , , , , cited]) =>
    cited.map((other) => ({ id: `example-${id}-${other}`, citingId: `example-${id}`, citedId: `example-${other}` })),
  ),
};
