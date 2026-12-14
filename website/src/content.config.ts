import { defineCollection } from 'astro:content';
import { docsLoader } from '@astrojs/starlight/loaders';
import { docsSchema } from '@astrojs/starlight/schema';
import { typedocLoader } from './lib/typedoc';

export const collections = {
  docs: defineCollection({
    loader: typedocLoader(docsLoader()),
    schema: docsSchema(),
  }),
};
