'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { buildFieldEncapsulation } = require('../src/java/encapsulate-fields');

const carUri = 'file:///fixture/Car.java';
const garageUri = 'file:///fixture/Garage.java';
const car = 'package fixture;\npublic final class Car {\n    public String color;\n    public String repaint() { return color; }\n}\n';
const garage = 'package fixture;\npublic class Garage {\n    private Car car;\n    public void repaint(String newColor) {\n        car.color = newColor;\n    }\n    public String see() { return car.color; }\n}\n';
const point = (uri, text, match, from = 0) => {
  const start = text.indexOf(match, from);
  assert.ok(start >= 0);
  return { uri, start, end: start + match.length };
};
function plan(overrides = {}) {
  return buildFieldEncapsulation({
    ownerUri: carUri, ownerText: car, offset: car.indexOf('class Car'),
    sources: [{ uri: carUri, text: car }, { uri: garageUri, text: garage }],
    selected: [{ name: 'color', getter: true, setter: true }],
    references: { color: [
      point(carUri, car, 'color', car.indexOf('return ')),
      point(garageUri, garage, 'color', garage.indexOf('car.color')),
      point(garageUri, garage, 'color', garage.indexOf('return car.color'))
    ] }, ...overrides
  });
}

test('Encapsulate Fields updates a public field, generated accessors and bound external reads/writes', () => {
  const result = plan(), byUri = new Map(result.updates.map(row => [row.uri, row.after]));
  assert.equal(result.referenceCount, 3);
  assert.match(byUri.get(carUri), /private String color;/);
  assert.match(byUri.get(carUri), /public String getColor\(\)/);
  assert.match(byUri.get(carUri), /public void setColor\(String color\)/);
  assert.match(byUri.get(carUri), /return color;/, 'Own direct access stays when the option is off.');
  assert.match(byUri.get(garageUri), /car\.setColor\(newColor\);/);
  assert.match(byUri.get(garageUri), /return car\.getColor\(\);/);
});

test('Use accessor even when accessible rewrites the selected owner reference', () => {
  const result = plan({ useAccessorsWhenAccessible: true });
  const changed = result.updates.find(row => row.uri === carUri).after;
  assert.match(changed, /return getColor\(\);/);
});

test('field annotations remain on the field while a missing visibility is inserted before its type', () => {
  const annotated = car.replace('public String color;', '@Deprecated String color;');
  const result = plan({ ownerText: annotated,
    sources: [{ uri: carUri, text: annotated }, { uri: garageUri, text: garage }],
    references: { color: [point(carUri, annotated, 'color', annotated.indexOf('return ')),
      point(garageUri, garage, 'color', garage.indexOf('car.color')),
      point(garageUri, garage, 'color', garage.indexOf('return car.color'))] } });
  const changed = result.updates.find(row => row.uri === carUri).after;
  assert.match(changed, /@Deprecated private String color;/);
});

test('Unreviewed field usage forms and files abort the whole proposal', () => {
  const compound = garage.replace('car.color = newColor;', 'car.color += newColor;');
  assert.throws(() => plan({ sources: [{ uri: carUri, text: car }, { uri: garageUri, text: compound }],
    references: { color: [point(garageUri, compound, 'color')] } }), /compound|Increment/);
  assert.throws(() => plan({ references: { color: [{ uri: 'file:///fixture/Outside.java', start: 0, end: 5 }] } }),
    /outside the reviewed/);
  const nested = garage.replace('car.color = newColor;', 'car.color = car.color + newColor;');
  assert.throws(() => plan({ sources: [{ uri: carUri, text: car }, { uri: garageUri, text: nested }],
    references: { color: [point(garageUri, nested, 'color'), point(garageUri, nested, 'color', nested.indexOf('= car.'))] } }),
    /overlap/);
});

test('Final fields reject setters, and selected field names must be unique', () => {
  const finalSource = car.replace('public String color;', 'public final String color = "red";');
  assert.throws(() => plan({ ownerText: finalSource,
    sources: [{ uri: carUri, text: finalSource }, { uri: garageUri, text: garage }] }),
    /eligible fields/);
  assert.throws(() => plan({ selected: [
    { name: 'color', getter: true, setter: true }, { name: 'color', getter: true, setter: false }
  ] }), /distinct eligible/);
  assert.throws(() => plan({ fieldVisibility: 'package' }), /requires replacing every/);
});

test('rewritten uses require a final root owner so inherited or overriding accessors cannot change dispatch', () => {
  const nonfinal = car.replace('final class Car', 'class Car');
  assert.throws(() => plan({ ownerText: nonfinal,
    sources: [{ uri: carUri, text: nonfinal }, { uri: garageUri, text: garage }],
    references: { color: [point(garageUri, garage, 'color', garage.indexOf('car.color'))] }
  }), /final class without/);

  for (const inherited of [car.replace('class Car {', 'class Car extends Base {'),
    car.replace('class Car {', 'class Car implements Contract {')]) {
    assert.throws(() => plan({ ownerText: inherited,
      sources: [{ uri: carUri, text: inherited }, { uri: garageUri, text: garage }]
    }), /Inherited methods can change dispatch/);
  }
});
