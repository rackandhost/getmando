import { Injectable, inject } from '@angular/core';
import {
  DashboardConfig,
  DashboardConfigSchema,
  toCanonicalYaml,
} from '../models/dashboard.models';

import { ParseError, YamlParserService } from './yaml-parser.service';

export type ConfigValidationResult =
  | { readonly success: true; readonly config: DashboardConfig }
  | { readonly success: false; readonly errors: readonly ParseError[] };

/** Parses dashboard YAML and emits normalized dashboard YAML for browser-only export. */
@Injectable({ providedIn: 'root' })
export class YamlCodecService {
  private readonly yamlParser = inject(YamlParserService);

  parse(content: string): ConfigValidationResult {
    const result = this.yamlParser.parseYaml(content);
    return result.success
      ? { success: true, config: result.data! }
      : { success: false, errors: result.errors ?? [] };
  }

  serialize(config: DashboardConfig): string {
    return toCanonicalYaml(DashboardConfigSchema.parse(config));
  }
}
