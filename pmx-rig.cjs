'use strict';
// PMX physics guide | Node.js | inspect → plan → apply → verify
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {createHash} = require('node:crypto');

// PMX binary reader
function readPmx(buffer) {
  let offset = 0;
  const take = (size) => {
    const start = offset;
    if (!Number.isSafeInteger(size) || size < 0) throw Error(`Invalid field size at byte ${start}`);
    offset += size;
    if (offset > buffer.length) throw Error(`Unexpected EOF at ${start}`);
    return start;
  };
  const uint8 = () => buffer.readUInt8(take(1));
  const uint16 = () => buffer.readUInt16LE(take(2));
  const int32 = () => buffer.readInt32LE(take(4));
  const float = () => buffer.readFloatLE(take(4));
  const vec = (count = 3) => Array.from({length: count}, float);
  const array = (count, read) => {
    if (count < 0 || count > buffer.length) throw Error(`Invalid count ${count} at ${offset}`);
    return Array.from({length: count}, (_, i) => read(i));
  };
  if (buffer.toString('ascii', take(4), 4) !== 'PMX ') throw Error('Invalid PMX signature');
  const rawVersion = float();
  const version = Math.round(rawVersion * 10) / 10;
  if (Math.abs(rawVersion - version) > 1e-5) throw Error("Invalid PMX version");
  if (version !== 2 && version !== 2.1) throw Error(`Unsupported PMX version ${version}`);
  const header = array(uint8(), uint8);
  const [encoding, additionalUv, vertexSize, textureSize, materialSize, boneSize, morphSize, rigidSize] = header;
  if (header.length !== 8 || ![0, 1].includes(encoding) || additionalUv > 4 || !header.slice(2).every((size) => [1, 2, 4].includes(size))) {
    throw Error('Invalid PMX header');
  }
  const string = () => {
    const length = int32();
    const start = take(length);
    return buffer.toString(encoding === 0 ? 'utf16le' : 'utf8', start, start + length);
  };
  const index = (size) => buffer.readIntLE(take(size), size);
  const boneIndex = () => index(boneSize);
  const name = string();
  const english = string();
  const comment = string();
  const englishComment = string();
  const vertices = array(int32(), () => {
    const position = vec();
    take(20 + 16 * additionalUv);
    const type = uint8();
    let weights;
    if (type === 0) {
      weights = [[boneIndex(), 1]];
    } else if (type === 1 || type === 3) {
      const ids = [boneIndex(), boneIndex()];
      const weight = float();
      weights = [[ids[0], weight], [ids[1], 1 - weight]];
      if (type === 3) take(36);
    } else if (type === 2 || type === 4) {
      const ids = array(4, boneIndex);
      weights = ids.map((id) => [id, float()]);
    } else {
      throw Error(`Unknown weight type ${type}`);
    }
    take(4);
    return {position, weights};
  });
  const faces = array(int32(), () => buffer.readUIntLE(take(vertexSize), vertexSize));
  const textures = array(int32(), string);
  let faceOffset = 0;
  const materials = array(int32(), () => {
    const name = string();
    const english = string();
    take(65);
    const texture = index(textureSize);
    const sphere = index(textureSize);
    const sphereMode = uint8();
    const toon = uint8() === 0 ? index(textureSize) : uint8();
    const memo = string();
    const faceCount = int32();
    const start = faceOffset;
    faceOffset += faceCount;
    return {name, english, texture, sphere, sphereMode, toon, memo, faceCount, start};
  });
  if (faceOffset !== faces.length) throw Error('Material face counts mismatch');
  const ikInvolved = new Set();
  const bones = array(int32(), (id) => {
    const name = string();
    const english = string();
    const position = vec();
    const parent = boneIndex();
    const layer = int32();
    const flags = uint16();
    const tail = flags & 1 ? boneIndex() : vec();
    const inherit = flags & 0x300 ? [boneIndex(), float()] : null;
    if (flags & 0x400) take(12);
    if (flags & 0x800) take(24);
    if (flags & 0x2000) take(4);
    if (flags & 0x20) {
      ikInvolved.add(id);
      ikInvolved.add(boneIndex());
      take(8);
      array(int32(), () => {
        ikInvolved.add(boneIndex());
        if (uint8()) take(24);
      });
    }
    return {name, english, position, parent, layer, flags, tail, inherit};
  });
  const morphSizes = [morphSize + 4, vertexSize + 12, boneSize + 28,
    ...Array(5).fill(vertexSize + 16), materialSize + 113, morphSize + 4, rigidSize + 25];
  const morphs = array(int32(), () => {
    const name = string();
    const english = string();
    const panel = uint8();
    const type = uint8();
    const count = int32();
    if (morphSizes[type] === undefined) throw Error(`Unknown morph type ${type}`);
    take(count * morphSizes[type]);
    return {name, english, panel, type, count};
  });
  const frames = array(int32(), () => {
    const name = string();
    const english = string();
    const special = uint8();
    const items = array(int32(), () => {
      const type = uint8();
      if (type !== 0 && type !== 1) throw Error(`Invalid display frame item ${type}`);
      return {type, target: index(type === 0 ? boneSize : morphSize)};
    });
    return {name, english, special, items};
  });
  const physicsOffset = offset;
  const rigids = array(int32(), () => ({
    name: string(), english: string(), bone: boneIndex(), group: uint8(), mask: uint16(),
    shape: uint8(), size: vec(), position: vec(), rotation: vec(), mass: float(),
    linear: float(), angular: float(), bounce: float(), friction: float(), mode: uint8(),
  }));
  const joints = array(int32(), () => ({
    name: string(), english: string(), type: uint8(), a: index(rigidSize), b: index(rigidSize),
    position: vec(), rotation: vec(), moveMin: vec(), moveMax: vec(), angleMin: vec(), angleMax: vec(),
    moveSpring: vec(), angleSpring: vec(),
  }));
  return {ikInvolved, version, header, encoding, boneSize, rigidSize, name, english, comment, englishComment,
    vertices, faces, textures, materials, bones, morphs, frames, physicsOffset, rigids, joints, tail: buffer.subarray(offset)};
}

// Bone selection, geometry and joint presets
const zero = [0, 0, 0];
const plus = (a, b) => a.map((value, axis) => value + b[axis]);
const minus = (a, b) => a.map((value, axis) => value - b[axis]);
const times = (a, factor) => a.map((value) => value * factor);
const dot = (a, b) => a.reduce((sum, value, axis) => sum + value * b[axis], 0);
const length = (a) => Math.hypot(...a);
const lerp = (a, b, t) => plus(a, times(minus(b, a), t));
const clamp = (x, lo, hi) => Math.max(lo, Math.min(hi, x));
const normalized = (name) => name.normalize('NFKC').toLowerCase().replace(/[\s_.-]/g, '');
const quantile = (items, f) => items.sort((a, b) => a - b)[Math.floor((items.length - 1) * f)];

const groups = {anchor: 0, body: 1, head: 2, legL: 3, legR: 4, arm: 5, hair: 6, skirt: 7, trim: 8, jewelry: 9, chest: 10};
const mask = (ids) => ids.reduce((value, id) => value | (1 << id), 0);
const kinds = ['hair', 'skirt', 'ribbon', 'pendant', 'earring', 'chest'];
const centerRoles = {
  pelvis: ['下半身', '骨盆', 'lower body', 'pelvis', 'hips'],
  torso: ['上半身', 'upper body', 'spine', 'spine 1'],
  chest: ['上半身2', '胸部', 'upper body 2', 'chest', 'spine 2'],
  upperChest: ['上半身3', 'upper body 3', 'upper chest', 'spine 3'],
  neck: ['首', '颈', '脖子', 'neck'],
  head: ['頭', '头', '头部', 'head'],
};
const sideRoles = {
  thigh: [['足', '大腿'], ['leg', 'thigh', 'up leg', 'upper leg']],
  knee: [['ひざ', '膝', '膝盖', '小腿'], ['knee', 'shin', 'calf', 'lower leg']],
  ankle: [['足首', '脚踝'], ['ankle', 'foot']],
  toe: [['つま先', '爪先', '脚尖', '脚趾'], ['toe', 'toes', 'toe base']],
  shoulder: [['肩', '肩膀'], ['shoulder', 'clavicle']],
  arm: [['腕', '上臂'], ['arm', 'upper arm']],
  elbow: [['ひじ', '肘', '手肘', '前臂'], ['elbow', 'forearm', 'lower arm']],
  wrist: [['手首', '手腕'], ['wrist', 'hand']],
  finger: [['中指1'], ['middle 1', 'middle finger 1', 'middle1']],
};

function classify(bone) {
  const name = `${bone.name} ${bone.english}`.normalize('NFKC').toLowerCase();
  const key = normalized(bone.name);
  if (/(?:end|tip|先端|末端)\d*$/.test(key)) return undefined;
  if (/^(?:p\d+)?(?:hair|hairbonegp|hairroot|髪|髪親|头发|发根|skirt|skirtroot|スカート|スカート親|裙摆|裙根)$/.test(key)) return undefined;
  if (/earring|earbob|イヤリング|ピアス|耳飾|耳环|耳坠/.test(name)) return 'earring';
  if (/hair|bangs|ponytail|あほ毛|アホ毛|前髪|後髪|後ろ髪|横髪|髪束|もみあげ|头发|发束|发尾|刘海|马尾|辫子/.test(name)) return 'hair';
  if (/skirt|dress[ _.-]*hem|スカート|裾|裙摆|裙边|衣摆/.test(name)) return 'skirt';
  if (/pendant|necklace|spine.*chain|ペンダント|ネックレス|吊坠|项链|挂件/.test(name)) return 'pendant';
  if (/ribbon|bows?|belt|scarf|リボン|ベルト|マフラー|蝴蝶结|飘带|丝带|腰带|围巾/.test(name)) return 'ribbon';
  if (/opai|oppai|breast|バスト|胸揺|胸摇/.test(name)) return 'chest';
  return undefined;
}

function analyze(model) {
  const samples = model.bones.map(() => []);
  const children = model.bones.map(() => []);
  for (const {position, weights} of model.vertices) {
    if (!position.every(Number.isFinite)) throw Error('PMX has a non-finite vertex position');
    for (const [id, weight] of weights) {
      if (samples[id] && weight >= .12) samples[id].push(position);
    }
  }
  model.bones.forEach((bone, id) => {
    if (!bone.position.every(Number.isFinite)) throw Error(`Invalid bone position at index ${id}`);
    if (bone.parent >= 0 && children[bone.parent]) children[bone.parent].push(id);
  });
  const y = model.vertices.map(({position}) => position[1]);
  const height = quantile(y, .995) - quantile(y, .005);
  if (!Number.isFinite(height) || height <= 0) throw Error('Cannot derive a positive model height from vertices');
  return {samples, children, height};
}

function pointSegmentDistance(point, a, b) {
  const delta = minus(b, a);
  const norm = dot(delta, delta);
  const t = norm ? clamp(dot(minus(point, a), delta) / norm, 0, 1) : 0;
  return length(minus(point, lerp(a, b, t)));
}

function capsule(a, b, radius) {
  const delta = minus(b, a);
  const span = length(delta);
  assert.ok(span > 0 && radius > 0, 'Degenerate capsule');
  const [x, y, z] = times(delta, (delta[1] < 0 ? -1 : 1) / span);
  return {shape: 2, size: [radius, span, 0], position: lerp(a, b, .5),
    rotation: [Math.atan2(z, y), 0, -Math.asin(clamp(x, -1, 1))], a, b};
}

function sphere(position, radius) {
  return {shape: 0, size: [radius, 0, 0], position, rotation: zero, a: position, b: position};
}

function selectBodyBones(model, overrides, warnings) {
  const aliases = new Map();
  model.bones.forEach((bone, index) => {
    for (const name of new Set([normalized(bone.name), normalized(bone.english)])) {
      if (!aliases.has(name)) aliases.set(name, []);
      aliases.get(name).push(index);
    }
  });
  const result = {};
  function select(role, names) {
    if (Object.hasOwn(overrides, role)) {
      if (overrides[role] !== null) result[role] = overrides[role];
      return;
    }
    for (const name of names) {
      const matches = aliases.get(normalized(name));
      if (matches?.length === 1) {
        result[role] = matches[0];
        return;
      }
      if (matches?.length > 1) {
        warnings.push(`Ambiguous ${role} alias "${name}": ${matches.join(', ')}. Set its index in rules.body.`);
        return;
      }
    }
  }
  for (const [role, names] of Object.entries(centerRoles)) select(role, names);
  for (const [side, japanese, english] of [['L', '左', 'left'], ['R', '右', 'right']]) {
    for (const [role, [ja, en]] of Object.entries(sideRoles)) {
      select(role + side, [...ja.map((name) => japanese + name),
        ...en.flatMap((name) => [english + name, name + english, name + side, side + name])]);
    }
  }
  return result;
}

function draftPlan(model, data, rules, sourceSha256) {
  const warnings = [];
  const {samples, children, height: h} = data;
  const ruleKeys = ['body', 'dynamic', 'omit', 'only'];
  assert.ok(rules && typeof rules === 'object' && !Array.isArray(rules) &&
    Object.keys(rules).every((key) => ruleKeys.includes(key)), 'Expected rules with body, dynamic, omit or only');
  const {body: bodyRules = {}, dynamic: dynamicRules = {}, omit = [], only = kinds} = rules;
  assert.ok(Array.isArray(only) && only.length && only.every((kind) => kinds.includes(kind)), 'Invalid rules.only dynamic types');
  assert.ok([bodyRules, dynamicRules].every((value) => value && typeof value === 'object' && !Array.isArray(value)), 'Invalid rule map');
  const validId = (id) => Number.isInteger(id) && id >= 0 && id < model.bones.length;
  const validRoles = new Set([...Object.keys(centerRoles), ...Object.keys(sideRoles).flatMap((key) => [key + 'L', key + 'R'])]);
  for (const [role, id] of Object.entries(bodyRules)) {
    assert.ok(validRoles.has(role) && (id === null || validId(id)), `Invalid body override for ${role}`);
  }
  for (const [id, kind] of Object.entries(dynamicRules)) {
    assert.ok(/^\d+$/.test(id) && validId(Number(id)) && kinds.includes(kind), `Invalid dynamic override at bone ${id}`);
  }
  assert.ok(Array.isArray(omit) && omit.every(validId), 'Invalid rules.omit bone indices');
  const omitted = new Set(omit);
  const body = selectBodyBones(model, bodyRules, warnings);
  const bodyIds = new Set(Object.values(body));
  assert.equal(bodyIds.size, Object.keys(body).length, "Two body roles share a bone. Set rules.body explicitly.");
  const candidates = new Map();
  model.bones.forEach((bone, id) => {
    if (omitted.has(id)) return;
    const override = dynamicRules[id];
    if (bodyIds.has(id)) {
      assert.ok(!override, `Bone ${id} is assigned both a body and a dynamic role`);
      return;
    }
    const kind = override || (samples[id].length > 0 ? classify(bone) : undefined);
    if (!only.includes(kind)) return;
    if (model.ikInvolved.has(id)) {
      warnings.push('Excluded IK bone ' + id + ' ' + bone.name);
      return;
    }
    if (bone.inherit || (bone.flags & 0x1000)) {
      warnings.push('Check inherited transform or after-physics bone ' + id + ' ' + bone.name);
    }
    if (!samples[id].length) warnings.push('Manual selection without weight samples: ' + id);
    candidates.set(id, kind);
  });

  const rigids = [];
  const joints = [];
  const byBone = new Map();
  const pos = (id) => model.bones[id]?.position;
  function addRigid(id, shape, info) {
    const bone = model.bones[id];
    const record = {name: bone.name, english: bone.english || bone.name, bone: id, mode: 0,
      group: groups.anchor, mask: 0, mass: 0, linear: .65, angular: .80, bounce: 0, friction: .19,
      ...shape, ...info};
    byBone.set(id, rigids.length);
    rigids.push(record);
  }
  function getTail(id) {
    const {tail, position} = model.bones[id];
    if (Array.isArray(tail)) return plus(position, tail);
    return pos(tail);
  }
  function fitBody(id, a, b, base, type, collisionGroups, fit = true) {
    if (id === undefined || byBone.has(id) || length(minus(b, a)) < h * .001) return;
    const radius = fit && samples[id].length >= 20
      ? clamp(quantile(samples[id].map((p) => pointSegmentDistance(p, a, b)), .51), base * .72, base * 1.22)
      : base;
    addRigid(id, capsule(a, b, radius), {group: type, mask: mask(collisionGroups)});
  }
  const hairTarget = [groups.hair];
  for (const [from, to, offset, radius] of [
    ['torso', 'chest', .053, .039], ['chest', 'upperChest', .057, .041], ['upperChest', 'neck', .092, .045], ['neck', 'head', .038, .021],
  ]) {
    const id = body[from];
    if (id === undefined) continue;
    const a = pos(id);
    const b = pos(body[to]) || (from === 'torso' || from === 'chest' ? pos(body.neck) : undefined) || plus(a, [0, h * offset, 0]);
    fitBody(id, lerp(a, b, .25), lerp(a, b, .74), h * radius, groups.body, hairTarget);
  }
  if (body.head !== undefined) {
    const a = pos(body.head);
    const headOffset = body.neck === undefined ? h * .02 : clamp(length(minus(a, pos(body.neck))) * .52, h * .012, h * .038);
    fitBody(body.head, plus(a, [0, headOffset + h * .021, 0]), plus(a, [0, headOffset + h * .075, 0]),
      h * .043, groups.head, hairTarget, false);
  }
  for (const [side, legGroup] of [['L', groups.legL], ['R', groups.legR]]) {
    const legTargets = [groups.skirt, groups.trim];
    const links = [
      ['thigh', 'knee', .031, legGroup, legTargets], ['knee', 'ankle', .027, legGroup, legTargets],
      ['ankle', 'toe', .025, legGroup, legTargets], ['toe', null, .020, legGroup, legTargets],
      ['shoulder', 'arm', .021, groups.arm, hairTarget], ['arm', 'elbow', .020, groups.arm, hairTarget],
      ['elbow', 'wrist', .018, groups.arm, hairTarget], ['wrist', 'finger', .017, groups.arm, hairTarget],
    ];
    for (const [from, to, radius, type, targets] of links) {
      const id = body[from + side];
      if (id === undefined) continue;
      const a = pos(id);
      const b = (to && pos(body[to + side])) || getTail(id);
      if (b && length(minus(a, b)) > h * .003) fitBody(id, lerp(a, b, .19), lerp(a, b, .83), h * radius, type, targets);
    }
  }

  const colliders = rigids.slice();
  const contactSamples = Array.from({length: 13}, (_, i) => i / 12);
  function clearAtRest(shape, collider) {
    const threshold = shape.size[0] + collider.size[0] + h * .003;
    return contactSamples.every((t) => pointSegmentDistance(lerp(shape.a, shape.b, t), collider.a, collider.b) >= threshold &&
      pointSegmentDistance(lerp(collider.a, collider.b, t), shape.a, shape.b) >= threshold);
  }
  function contacts(shape, type, choices) {
    return mask(choices.filter((id) => {
      const targets = colliders.filter((c) => c.group === id && c.mask & (1 << type));
      return targets.length && targets.every((c) => clearAtRest(shape, c));
    }));
  }

  const visiting = new Set();
  function addDynamic(id) {
    if (byBone.has(id)) return;
    if (visiting.has(id)) throw Error(`Cycle in selected bone chain at index ${id}`);
    visiting.add(id);
    const bone = model.bones[id];
    const parent = bone.parent;
    const kind = candidates.get(id);
    if (!validId(parent)) {
      warnings.push(`Skipped ${bone.name} (${id}): no valid parent bone for an anchor.`);
      visiting.delete(id);
      return;
    }
    if (candidates.has(parent)) addDynamic(parent);
    if (!byBone.has(parent)) addRigid(parent, sphere(bone.position, h * .005), {});
    const a = bone.position;
    const options = children[id].filter((next) => candidates.get(next) === kind && length(minus(a, pos(next))) > h * .001);
    if (options.length > 1) warnings.push('Branched dynamic bone ' + id + ', checked in index order: ' + options.join(','));
    const child = options[0];
    const b = child === undefined ? getTail(id) : pos(child);
    if (!b || length(minus(b, a)) <= h * .001) {
      warnings.push(`Skipped ${bone.name} (${id}): tail is missing or has zero length.`);
      visiting.delete(id);
      return;
    }
    const span = length(minus(b, a));
    const bang = /front|bangs|前髪|刘海/.test(bone.name.toLowerCase());
    const side = /side|横髪/.test(bone.name.toLowerCase());
    const spec = {
      hair: {group: groups.hair, r: [.0038, .0076], mass: .063, linear: .63, angular: .80,
        angles: bang ? [12, 7, 13] : side ? [18, 9, 18] : [21, 11, 21],
        spring: bang ? [3.4, 2.2, 3.4] : [3.2, 1.9, 3.2], targets: [groups.head, groups.body, groups.arm]},
      skirt: {group: groups.skirt, r: [.007, .0115], mass: .11, linear: .65, angular: .81,
        angles: [31, 12, 26], spring: [6.1, 3.8, 6.1], targets: [groups.legL, groups.legR]},
      ribbon: {group: groups.trim, r: [.0036, .0062], mass: .058, linear: .68, angular: .82,
        angles: [24, 11, 24], spring: [3.0, 1.8, 3.0], targets: [groups.legL, groups.legR]},
      pendant: {group: groups.trim, r: [.0032, .008], mass: .054, linear: .70, angular: .84,
        angles: [21, 10, 22], spring: [3.3, 1.9, 3.3], targets: []},
      earring: {group: groups.jewelry, r: [.0009, .0023], mass: .043, linear: .70, angular: .84,
        angles: [19, 9, 21], spring: [.36, .22, .36], targets: []},
      chest: {group: groups.chest, r: [.012, .017], mass: .32, linear: .84, angular: .89,
        angles: [6, 4, 6], spring: [8.5, 6.5, 8.5], targets: []},
    }[kind];
    const measured = quantile(samples[id].map((p) => pointSegmentDistance(p, a, b)), .52);
    const radius = clamp((measured ?? h * spec.r[0]) * .67, h * spec.r[0], h * spec.r[1]);
    const shape = kind === 'chest' ? sphere(lerp(a, b, .2), radius) : capsule(lerp(a, b, .24), lerp(a, b, .83), radius);
    const parentIndex = byBone.get(parent);
    const directBodyGroup = rigids[parentIndex].group;
    const targets = spec.targets.filter((group) => group !== directBodyGroup);
    const childIndex = rigids.length;
    addRigid(id, shape, {mode: 1, group: spec.group, mask: contacts(shape, spec.group, targets),
      mass: clamp(span * spec.mass * 20 / h, .022, .28), linear: spec.linear, angular: spec.angular});
    const angles = times(spec.angles, Math.PI / 180);
    joints.push({name: bone.name, english: bone.english || bone.name, a: parentIndex, b: childIndex, position: a,
      rotation: shape.rotation, moveMin: zero, moveMax: zero, angleMin: times(angles, -1), angleMax: angles,
      moveSpring: zero, angleSpring: spec.spring});
    visiting.delete(id);
  }

  for (const id of candidates.keys()) addDynamic(id);
  if (candidates.size === 0) warnings.push('No weighted secondary chains detected. Inspect bones and use rules.dynamic to identify them.');
  if (joints.length > 0 && !Object.hasOwn(body, 'head') && [...candidates.values()].includes('hair')) warnings.push('Head collision bone was not identified.');
  if ([...candidates.values()].includes('skirt') && !colliders.some((c) => c.group === groups.legL || c.group === groups.legR)) {
    warnings.push('Skirt detected with no leg colliders. Check rules.body.');
  }
  const counts = Object.fromEntries(kinds.map((kind) => [kind, 0]));
  for (const rigid of rigids) {
    if (rigid.mode === 1) counts[candidates.get(rigid.bone)]++;
    delete rigid.a;
    delete rigid.b;
  }
  return {schema: 1, sourceSha256, model: model.name, height: h, body, groups, dynamicByKind: counts, warnings, rigids, joints};
}

// Non-destructive binary writer
function requireEmptyPhysics(model) {
  if (model.rigids.length || model.joints.length) throw Error('This PMX already contains rigid bodies or joints');
  if (model.version === 2.1 && (model.tail.length !== 4 || model.tail.readInt32LE(0) !== 0)) {
    throw Error('Automatic insertion requires an empty PMX 2.1 soft-body section');
  }
  if (model.version === 2 && model.tail.length) throw Error('Unexpected data after PMX 2.0 physics');
  if (model.morphs.some(({type, count}) => type === 10 && count > 0)) {
    throw Error('This model uses impulse morphs with rigid-body references');
  }
}

function writePhysics(original, model, rigids, joints) {
  requireEmptyPhysics(model);
  const rigidSize = [1, 2, 4].find((size) => size >= model.rigidSize && rigids.length <= 2 ** (size * 8 - 1));
  assert.ok(rigidSize, 'Rigid index width exceeded');
  const prefix = Buffer.from(original.subarray(0, model.physicsOffset));
  // PMX header settings begin at byte 9. The eighth setting is the rigid-index width.
  prefix[16] = rigidSize;
  const chunks = [prefix];
  function put(value, size, method) {
    const bytes = Buffer.alloc(size);
    bytes[method](value, 0, size);
    chunks.push(bytes);
  }
  const i32 = (value) => put(value, 4, 'writeInt32LE');
  const u8 = (value) => put(value, 1, 'writeUInt8');
  const u16 = (value) => put(value, 2, 'writeUInt16LE');
  const index = (value, size) => put(value, size, 'writeIntLE');
  const f32 = (value) => {
    assert.ok(Number.isFinite(value), 'Non-finite physics parameter');
    put(value, 4, 'writeFloatLE');
  };
  const vector = (values) => values.forEach(f32);
  function string(value) {
    const bytes = Buffer.from(value, model.encoding === 0 ? 'utf16le' : 'utf8');
    i32(bytes.length);
    chunks.push(bytes);
  }

  i32(rigids.length);
  for (const r of rigids) {
    string(r.name);
    string(r.english);
    index(r.bone, model.boneSize);
    u8(r.group);
    u16(r.mask);
    u8(r.shape);
    vector(r.size);
    vector(r.position);
    vector(r.rotation);
    [r.mass, r.linear, r.angular, r.bounce, r.friction].forEach(f32);
    u8(r.mode);
  }

  i32(joints.length);
  for (const j of joints) {
    string(j.name);
    string(j.english);
    u8(0);
    index(j.a, rigidSize);
    index(j.b, rigidSize);
    [j.position, j.rotation, j.moveMin, j.moveMax, j.angleMin, j.angleMax, j.moveSpring, j.angleSpring].forEach(vector);
  }

  const output = Buffer.concat([...chunks, model.tail]);
  const check = readPmx(output);
  assert.ok(output.subarray(0, check.physicsOffset).equals(prefix));
  assert.equal(check.rigids.length, rigids.length);
  assert.equal(check.joints.length, joints.length);
  assert.ok(check.tail.equals(model.tail));
  for (const r of check.rigids) {
    assert.ok(r.bone >= -1 && r.bone < model.bones.length);
    assert.ok(r.group >= 0 && r.group < 16);
    assert.ok([0, 1, 2].includes(r.shape));
    assert.ok([0, 1, 2].includes(r.mode));
    assert.ok(r.size.slice(0, [1, 3, 2][r.shape]).every((value) => value > 0));
  }
  for (const j of check.joints) {
    assert.ok(j.a >= 0 && j.a < rigids.length);
    assert.ok(j.b >= 0 && j.b < rigids.length && j.a !== j.b);
  }
  return output;
}

// Commands and checks
const checksum = (bytes) => createHash('sha256').update(bytes).digest('hex');
const json = (value) => JSON.stringify(value, null, 2);
const readJson = (filename) => JSON.parse(fs.readFileSync(filename, 'utf8').replace(/^\uFEFF/, ''));
const save = (filename, bytes) => fs.writeFileSync(filename, bytes, {flag: 'wx'});

function describe(model) {
  const {height, samples, children} = analyze(model);
  const materials = model.bones.map(() => new Set());
  model.materials.forEach((m, i) => {
    for (let f = m.start; f < m.start + m.faceCount; f++) {
      for (const [id, w] of model.vertices[model.faces[f]].weights) {
        if (w >= .12 && materials[id]) materials[id].add(i);
      }
    }
  });
  return {name: model.name, version: model.version, height, vertices: model.vertices.length,
    header: model.header, physicsOffset: model.physicsOffset, tailBytes: model.tail.length,
    impulseMorphs: model.morphs.filter(m => m.type === 10 && m.count > 0).length,
    materials: model.materials.map(m => m.name), existingRigids: model.rigids.length, existingJoints: model.joints.length, textures: model.textures,
    bones: model.bones.map((bone, index) => {
      const weighted = samples[index];
      const bounds = weighted.length ? [Math.min, Math.max].map((choose) => [0, 1, 2].map((axis) =>
        weighted.reduce((value, point) => choose(value, point[axis]), weighted[0][axis]))) : null;
      return {index, name: bone.name, english: bone.english, parent: bone.parent, position: bone.position,
        tail: bone.tail, flags: bone.flags, children: children[index], inherit: bone.inherit,
        ikInvolved: model.ikInvolved.has(index), materials: [...materials[index]], weightedVertices: weighted.length, bounds, candidate: classify(bone)};
    })};
}

function validateRecords(model, {rigids, joints}) {
  const vector = (v) => Array.isArray(v) && v.length === 3 && v.every(Number.isFinite);
  const numeric = (v, min, max) => Number.isFinite(v) && v >= min && v <= max;
  assert.ok(Array.isArray(rigids) && rigids.length && Array.isArray(joints), 'Expected rigid and joint arrays with at least one rigid');
  for (const [i, r] of rigids.entries()) {
    assert.ok(typeof r.name === 'string' && typeof r.english === 'string', `Invalid name on rigid ${i}`);
    assert.ok(Number.isInteger(r.bone) && numeric(r.bone, -1, model.bones.length - 1), `Invalid bone on rigid ${i}`);
    assert.ok(Number.isInteger(r.group) && numeric(r.group, 0, 15) && Number.isInteger(r.mask) && numeric(r.mask, 0, 65535), `Invalid group or mask on rigid ${i}`);
    assert.ok([0, 1, 2].includes(r.mode) && [0, 1, 2].includes(r.shape), `Invalid shape or mode on rigid ${i}`);
    assert.ok([r.size, r.position, r.rotation].every(vector) && r.size.slice(0, [1, 3, 2][r.shape]).every((v) => v > 0), `Invalid geometry on rigid ${i}`);
    assert.ok(numeric(r.mass, r.mode === 0 ? 0 : 1e-8, 1e8) && [r.linear, r.angular, r.bounce].every((v) => numeric(v, 0, 1)) &&
      numeric(r.friction, 0, 1e4), `Invalid physical parameters on rigid ${i}`);
  }
  for (const [i, j] of joints.entries()) {
    assert.ok(typeof j.name === 'string' && typeof j.english === 'string', `Invalid name on joint ${i}`);
    assert.ok([j.a, j.b].every((id) => Number.isInteger(id) && numeric(id, 0, rigids.length - 1)) && j.a !== j.b, `Invalid pair on joint ${i}`);
    const vectors = [j.position, j.rotation, j.moveMin, j.moveMax, j.angleMin, j.angleMax, j.moveSpring, j.angleSpring];
    assert.ok(vectors.every(vector), `Invalid vector on joint ${i}`);
    assert.ok(j.moveMin.every((v, axis) => v <= j.moveMax[axis]) && j.angleMin.every((v, axis) => v <= j.angleMax[axis]), `Flipped limits on joint ${i}`);
    assert.ok([...j.moveSpring, ...j.angleSpring].every((v) => v >= 0), `Negative spring on joint ${i}`);
  }
}

function checkChains(model, {rigids, joints}) {
  const used = new Set(), linked = new Set();
  for (const r of rigids) {
    assert.ok(r.bone >= 0 && !used.has(r.bone), 'Missing or duplicate binding ' + r.bone);
    used.add(r.bone);
    assert.ok(r.mode === 0 || (r.mode === 1 && !model.ikInvolved.has(r.bone)), 'Unexpected mode or dynamic IK bone');
  }
  assert.ok(joints.length > 0, 'No dynamic joints. Check names, weights and rules before applying.');
  for (const j of joints) {
    const child = rigids[j.b], bone = model.bones[child.bone];
    assert.ok((j.type ?? 0) === 0 && child.mode === 1 && j.a < j.b && !linked.has(j.b), 'Invalid parent order or duplicate child');
    assert.equal(rigids[j.a].bone, bone.parent, 'Expected direct parent for ' + child.name);
    assert.ok(j.position.every((v,i) => Math.abs(v - bone.position[i]) < 1e-5), 'Misplaced pivot ' + child.name);
    assert.ok([...j.moveMin,...j.moveMax,...j.moveSpring].every(v => v === 0), 'Translation must stay locked');
    linked.add(j.b);
  }
  assert.equal(linked.size, rigids.filter(r => r.mode === 1).length, 'Unconnected dynamic rigid');
}

function verify(source, base, output, patched) {
  requireEmptyPhysics(base);
  checkChains(patched, patched);
  const expected = Buffer.from(source.subarray(0, base.physicsOffset));
  expected[16] = patched.rigidSize;
  assert.ok(output.subarray(0, patched.physicsOffset).equals(expected), 'Data outside physics changed');
  assert.ok(patched.tail.equals(base.tail), 'Data after physics changed');
  assert.ok(patched.rigidSize >= base.rigidSize, 'Unexpected reduction of rigid-index width');
  validateRecords(patched, patched);
}

function textureFile(modelPath, value) {
  // PMX paths are commonly Windows-style even on other platforms.
  if (!value || /^[\\/]|:/.test(value)) return undefined;
  const parts = value.split(/[\\/]/).filter((part) => part && part !== '.');
  if (!parts.length || parts.some((part) => /[. ]$|[<>"|?*\u0000-\u001f]/.test(part) ||
      /^(?:con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i.test(part))) return undefined;
  let file = path.dirname(path.resolve(modelPath));
  for (const part of parts) {
    file = path.join(file, part);
    if (fs.lstatSync(file, {throwIfNoEntry: false})?.isSymbolicLink()) return undefined;
  }
  return file;
}

function hasFile(filename) {
  return !!filename && fs.statSync(filename, {throwIfNoEntry: false})?.isFile() === true;
}

function copyTextures(input, output, textures) {
  const copied = [];
  const missing = [];
  const needsReview = [];
  const collisions = [];
  for (const relative of new Set(textures)) {
    if (!relative) continue;
    const from = textureFile(input, relative);
    const to = textureFile(output, relative);
    if (!from || !to) {
      needsReview.push(relative);
    } else if (!hasFile(from)) {
      missing.push(relative);
    } else if (hasFile(to)) {
      if (!fs.readFileSync(from).equals(fs.readFileSync(to))) collisions.push(relative);
    } else {
      fs.mkdirSync(path.dirname(to), {recursive: true});
      fs.copyFileSync(from, to, fs.constants.COPYFILE_EXCL);
      copied.push(relative);
    }
  }
  return {copied, missing, needsReview, collisions};
}

function main(command, args) {
  const allowed = {inspect: [1], plan: [2, 3], apply: [3], verify: [2], 'copy-textures': [2]};
  if (!allowed[command]?.includes(args.length)) {
    throw Error([
      'node pmx-rig.cjs inspect <model.pmx>',
      'node pmx-rig.cjs plan <model.pmx> <plan.json> [rules.json]',
      'node pmx-rig.cjs apply <model.pmx> <plan.json> <output.pmx>',
      'node pmx-rig.cjs verify <model.pmx> <output.pmx>',
      'node pmx-rig.cjs copy-textures <model.pmx> <output.pmx>',
    ].join('\n'));
  }
  const [input, second, third] = args;
  const original = fs.readFileSync(input);
  const model = readPmx(original);
  if (command === 'inspect') return {sourceSha256: checksum(original), ...describe(model)};
  if (command === 'plan') {
    requireEmptyPhysics(model);
    const rules = third ? readJson(third) : {};
    const plan = draftPlan(model, analyze(model), rules, checksum(original));
    save(second, json(plan) + '\n');
    return {plan: second, rigids: plan.rigids.length, joints: plan.joints.length, dynamicByKind: plan.dynamicByKind,
      warnings: plan.warnings};
  }
  if (command === 'apply') {
    const plan = readJson(second);
    assert.equal(plan.schema, 1, 'Unsupported plan schema');
    assert.equal(plan.sourceSha256, checksum(original), 'Plan was created for a different PMX');
    validateRecords(model, plan);
    checkChains(model, plan);
    const output = writePhysics(original, model, plan.rigids, plan.joints);
    verify(original, model, output, readPmx(output));
    save(third, output);
    return {output: third, rigids: plan.rigids.length, joints: plan.joints.length};
  }
  const output = fs.readFileSync(second);
  const patched = readPmx(output);
  verify(original, model, output, patched);
  if (command === 'copy-textures') return copyTextures(input, second, patched.textures);
  return {unchangedModelData: true, rigidIndexWidth: patched.rigidSize, rigids: patched.rigids.length,
    joints: patched.joints.length, missingTextures: patched.textures.filter((value) => value && !hasFile(textureFile(second, value)))};
}

try {
  console.log(json(main(process.argv[2], process.argv.slice(3))));
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
