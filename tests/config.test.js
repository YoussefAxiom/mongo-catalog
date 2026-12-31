import test, { describe } from 'node:test';
import assert from 'node:assert/strict';
import { withCredentials } from '../src/config.js';

describe('connection string credentials', () => {
  test('credentials are added when the uri has none', () => {
    const uri = withCredentials('mongodb+srv://cluster0.example.mongodb.net/', 'catalog_app', 'p@ss word');
    assert.equal(uri, 'mongodb+srv://catalog_app:p%40ss%20word@cluster0.example.mongodb.net/');
  });

  test('an uri that already carries a user is left alone', () => {
    const uri = withCredentials('mongodb://alice:secret@host:27017/', 'catalog_app', 'other');
    assert.equal(uri, 'mongodb://alice:secret@host:27017/');
  });

  test('no username or password means the uri is untouched', () => {
    assert.equal(withCredentials('mongodb://127.0.0.1:27017', undefined, 'x'), 'mongodb://127.0.0.1:27017');
    assert.equal(withCredentials('mongodb://127.0.0.1:27017', 'x', ''), 'mongodb://127.0.0.1:27017');
  });
});
