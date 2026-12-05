'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { analyzeJavaSources } = require('../src/java/signature-compiler');
const { buildFieldEncapsulation } = require('../src/java/encapsulate-fields');

const configPath = process.env.RB_EXISTING_SOURCES_JDT_CONFIG;

test('encapsulated cross-file getter and setter usages compile under the independent JDK',
  { skip: !configPath && 'Provide an independent JDK/JDT config.', timeout: 120000 }, async () => {
    const { javaHome } = JSON.parse(fs.readFileSync(configPath, 'utf8'));
    const carUri = 'file:///fixture/Car.java', garageUri = 'file:///fixture/Garage.java';
    const car = 'package fixture;\npublic final class Car {\n    public String color;\n    public String own() { return color; }\n}\n';
    const garage = 'package fixture;\npublic class Garage {\n    private Car car = new Car();\n' +
      '    public void repaint(String value) {\n        car.color = value;\n    }\n' +
      '    public String see() { return car.color; }\n}\n';
    const sources = [{ uri: carUri, text: car }, { uri: garageUri, text: garage }];
    const at = (uri, text, after) => {
      const start = text.indexOf('color', after);
      assert.ok(start >= 0);
      return { uri, start, end: start + 'color'.length };
    };
    const result = buildFieldEncapsulation({ ownerUri: carUri, ownerText: car,
      offset: car.indexOf('class Car'), sources,
      selected: [{ name: 'color', getter: true, setter: true }],
      references: { color: [at(carUri, car, car.indexOf('return')),
        at(garageUri, garage, garage.indexOf('car.color')),
        at(garageUri, garage, garage.indexOf('return car.color'))] } });
    const updated = new Map(result.updates.map(row => [row.uri, row.after]));
    const before = await analyzeJavaSources({ javaHome, sources, release: 25 });
    const after = await analyzeJavaSources({ javaHome,
      sources: sources.map(source => ({ ...source, text: updated.get(source.uri) || source.text })), release: 25 });
    assert.deepEqual(before.errors, []);
    assert.deepEqual(after.errors, []);
    assert.match(updated.get(garageUri), /car\.setColor\(value\)/);
    assert.match(updated.get(garageUri), /car\.getColor\(\)/);
  });
