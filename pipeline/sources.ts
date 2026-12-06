import type { DigestOptions, Source, SourceKind } from './types';

const feed = (id: string, name: string, kind: SourceKind, url: string, digest?: DigestOptions): Source => ({
  id,
  name,
  kind,
  fetcher: { type: 'feed', url, digest },
});

/**
 * Every source the pipeline reads. To add a site with an RSS or Atom feed, add one `feed(...)`
 * line. Pass a `digest` argument for link-roundup newsletters so the stories they point to
 * are picked up as well.
 */
export const SOURCES: Source[] = [
  // Frontier labs
  feed('openai', 'OpenAI', 'lab', 'https://openai.com/news/rss.xml'),
  { id: 'anthropic', name: 'Anthropic', kind: 'lab', fetcher: { type: 'anthropic-sitemap' } },
  feed('google-deepmind', 'Google DeepMind', 'lab', 'https://deepmind.google/blog/rss.xml'),
  feed('google-research', 'Google Research', 'lab', 'https://research.google/blog/rss/'),
  feed('google-ai', 'Google AI Blog', 'lab', 'https://blog.google/technology/ai/rss/'),
  { id: 'meta-ai', name: 'Meta AI', kind: 'lab', fetcher: { type: 'listing', url: 'https://ai.meta.com/blog/', pathPrefix: '/blog/' } },
  { id: 'xai', name: 'xAI', kind: 'lab', fetcher: { type: 'listing', url: 'https://x.ai/news', pathPrefix: '/news/' } },
  feed('mistral', 'Mistral AI', 'lab', 'https://mistral.ai/rss.xml'),
  feed('microsoft-research', 'Microsoft Research', 'lab', 'https://www.microsoft.com/en-us/research/feed/'),
  feed('apple-ml', 'Apple Machine Learning Research', 'lab', 'https://machinelearning.apple.com/rss.xml'),
  feed('amazon-science', 'Amazon Science', 'lab', 'https://www.amazon.science/index.rss'),
  feed('nvidia', 'NVIDIA Blog', 'lab', 'https://blogs.nvidia.com/feed/'),
  feed('qwen', 'Qwen (Alibaba)', 'lab', 'https://qwenlm.github.io/blog/index.xml'),
  feed('hugging-face', 'Hugging Face Blog', 'lab', 'https://huggingface.co/blog/feed.xml'),

  // Research organisations and safety
  feed('metr', 'METR', 'research', 'https://metr.org/feed.xml'),
  feed('epoch-ai', 'Epoch AI', 'research', 'https://epoch.ai/atom.xml'),
  feed('alignment-forum', 'Alignment Forum', 'research', 'https://www.alignmentforum.org/feed.xml'),
  feed('redwood', 'Redwood Research', 'research', 'https://blog.redwoodresearch.org/feed'),
  feed('bair', 'Berkeley AI Research', 'research', 'https://bair.berkeley.edu/blog/feed.xml'),
  feed('lilian-weng', "Lil'Log (Lilian Weng)", 'research', 'https://lilianweng.github.io/index.xml'),

  // Papers
  { id: 'hf-daily-papers', name: 'Hugging Face Daily Papers', kind: 'papers', fetcher: { type: 'hf-daily-papers' } },

  // Analysis and essays. Import AI and AINews (inside the Latent Space feed) are also link roundups.
  feed('import-ai', 'Import AI', 'analysis', 'https://importai.substack.com/feed', {}),
  feed('latent-space', 'Latent Space / AINews', 'analysis', 'https://www.latent.space/feed', {
    titlePattern: /^\[AINews\]/,
    corroborateOnly: true,
  }),
  feed('simon-willison', 'Simon Willison', 'analysis', 'https://simonwillison.net/atom/everything/'),
  feed('interconnects', 'Interconnects', 'analysis', 'https://www.interconnects.ai/feed'),
  feed('zvi', "Don't Worry About the Vase (Zvi)", 'analysis', 'https://thezvi.substack.com/feed'),
  feed('ahead-of-ai', 'Ahead of AI', 'analysis', 'https://magazine.sebastianraschka.com/feed'),
  feed('one-useful-thing', 'One Useful Thing', 'analysis', 'https://www.oneusefulthing.org/feed'),
  feed('understanding-ai', 'Understanding AI', 'analysis', 'https://www.understandingai.org/feed'),
  feed('normal-tech', 'AI as Normal Technology', 'analysis', 'https://www.normaltech.ai/feed'),
  feed('the-gradient', 'The Gradient', 'analysis', 'https://thegradient.pub/rss/'),
  feed('semianalysis', 'SemiAnalysis', 'analysis', 'https://www.semianalysis.com/feed'),
  feed('chinatalk', 'ChinaTalk', 'analysis', 'https://www.chinatalk.media/feed'),

  // News. The Verge and Ars Technica are not here because their robots.txt turns AI assistants
  // away ("User-agent: Claude-User / Disallow: /"), which the pipeline respects. Their stories
  // still arrive as links from newsletters and Hacker News.
  feed('techcrunch', 'TechCrunch', 'news', 'https://techcrunch.com/category/artificial-intelligence/feed/'),
  feed('mit-tech-review', 'MIT Technology Review', 'news', 'https://www.technologyreview.com/topic/artificial-intelligence/feed'),
  feed('the-decoder', 'The Decoder', 'news', 'https://the-decoder.com/feed/'),

  // Community signal
  {
    id: 'hacker-news',
    name: 'Hacker News',
    kind: 'community',
    fetcher: {
      type: 'hacker-news',
      minPoints: 100,
      queries: [
        'AI', 'AGI', 'LLM', 'LLMs', 'GPT', 'ChatGPT', 'OpenAI', 'Anthropic', 'Claude', 'Gemini', 'DeepMind',
        'Mistral', 'Llama', 'Grok', 'Qwen', 'DeepSeek', 'Nvidia', 'GPU', 'model', 'models', 'neural',
        'machine learning', 'transformer', 'inference', 'agent', 'agents', 'alignment',
      ],
    },
  },

  // Link-roundup newsletters read only for the stories they point to
  { id: 'tldr-ai', name: 'TLDR AI', kind: 'digest', fetcher: { type: 'tldr', feedUrl: 'https://tldr.tech/api/rss/ai' } },
];
