import {describe, expect, it} from 'vitest';
import {parseAgentConfig} from '../src/shared/agent-config';

describe('Agent config import', () => {
  it('imports one Agent for review with its icon and protected directories', () => {
    expect(parseAgentConfig(JSON.stringify({id: 'example', name: 'Example Agent', icon: 'code', target_dir: '/tmp/example', native_dirs_json: '["/tmp/native"]', protected_names_json: '["builtin"]'}), 4)).toEqual({id: 'example', name: 'Example Agent', icon: 'code', target_dir: '/tmp/example', native_dirs_json: '["/tmp/native"]', protected_names_json: '["builtin"]', sort_order: 4});
  });
  it('defaults optional fields and rejects malformed imports before saving', () => {
    expect(parseAgentConfig('{"id":"a","name":"A","target_dir":""}', 0)).toMatchObject({icon: '', native_dirs_json: '[]', protected_names_json: '[]'});
    for (const text of ['[]', 'null', '{}', '{"id":"a","name":"A","target_dir":"","native_dirs_json":"{}"}', '{"id":"a","name":"A","target_dir":"","icon":1}']) expect(() => parseAgentConfig(text, 0)).toThrow();
  });
});
