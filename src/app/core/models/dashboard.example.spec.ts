import { promises as fs } from 'node:fs';
import path from 'node:path';

import { TestBed } from '@angular/core/testing';
import * as yaml from 'js-yaml';
import { z } from 'zod';

import { YamlCodecService } from '../services/yaml-codec.service';

import {
  BookmarkSchema,
  CategorySchema,
  DashboardConfigSchema,
  DashboardMetadataSchema,
  DashboardSettingsSchema,
  IconConfigSchema,
  SelfhostedAppSchema,
} from './dashboard.models';

const EXAMPLE_PATH = path.join(process.cwd(), 'config/dashboard.example.yaml');

/**
 * Fields the example is allowed to leave out, as `section.field` with the reason. Empty on purpose:
 * the example is the user-facing reference, so a new schema field belongs in it.
 */
const NOT_EXEMPLIFIED: Record<string, string> = {};

/** The example as written, before the schema fills defaults in: only its shape matters here. */
const Fields = z.record(z.string(), z.unknown());
const WrittenExample = z
  .object({
    metadata: Fields,
    categories: z.array(Fields),
    applications: z.array(Fields),
    bookmarks: z.array(Fields),
    settings: Fields,
  })
  .catchall(z.unknown());

async function readExampleText() {
  return fs.readFile(EXAMPLE_PATH, 'utf8');
}

/** The keys used by at least one item of a collection. */
function keysUsedBy(items: Record<string, unknown>[]) {
  return new Set(items.flatMap((item) => Object.keys(item)));
}

describe('config/dashboard.example.yaml', () => {
  it('exemplifies every field of the configuration schema', async () => {
    const example = WrittenExample.parse(yaml.load(await readExampleText()));
    const icons = [...example.applications, ...example.bookmarks].map((item) =>
      Fields.parse(item['icon']),
    );

    const expected: Record<string, { schemaKeys: string[]; used: Set<string> }> = {
      config: {
        schemaKeys: Object.keys(DashboardConfigSchema.shape),
        used: new Set(Object.keys(example)),
      },
      metadata: {
        schemaKeys: Object.keys(DashboardMetadataSchema.shape),
        used: new Set(Object.keys(example.metadata)),
      },
      settings: {
        schemaKeys: Object.keys(DashboardSettingsSchema.shape),
        used: new Set(Object.keys(example.settings)),
      },
      categories: {
        schemaKeys: Object.keys(CategorySchema.shape),
        used: keysUsedBy(example.categories),
      },
      applications: {
        schemaKeys: Object.keys(SelfhostedAppSchema.shape),
        used: keysUsedBy(example.applications),
      },
      bookmarks: {
        schemaKeys: Object.keys(BookmarkSchema.shape),
        used: keysUsedBy(example.bookmarks),
      },
      icon: { schemaKeys: Object.keys(IconConfigSchema.shape), used: keysUsedBy(icons) },
    };

    const missing = Object.entries(expected).flatMap(([section, { schemaKeys, used }]) =>
      schemaKeys
        .filter((key) => !used.has(key) && !(`${section}.${key}` in NOT_EXEMPLIFIED))
        .map((key) => `${section}.${key}`),
    );

    expect(missing).toEqual([]);
  });

  it('is accepted by the schema', async () => {
    const result = DashboardConfigSchema.safeParse(yaml.load(await readExampleText()));

    expect(result.success).toBe(true);
  });

  it('survives parse, serialize and parse', async () => {
    TestBed.configureTestingModule({ providers: [YamlCodecService] });
    const codec = TestBed.inject(YamlCodecService);

    const first = codec.parse(await readExampleText());
    expect(first.success).toBe(true);
    if (!first.success) return;

    const second = codec.parse(codec.serialize(first.config));

    expect(second.success).toBe(true);
    if (second.success) expect(second.config).toEqual(first.config);
  });
});
