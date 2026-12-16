import { z } from 'astro/zod';
import { defineCollection } from 'astro:content';
import { docsLoader } from '@astrojs/starlight/loaders';
import { docsSchema } from '@astrojs/starlight/schema';
import { typedocLoader } from './lib/typedoc';

export const collections = {
  docs: defineCollection({
    loader: typedocLoader(docsLoader()),
    schema: docsSchema({ extend: z.object({ outline: z.string().optional() }) }),
  }),
};
