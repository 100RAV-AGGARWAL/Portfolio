import { avatarAsset } from '../../data/avatar.js';

/** Select the reviewed GLB expression; all shape editing happens offline. */
export function applyAvatarExpression(model) {
  const body = model.getObjectByName('avaturn_body');
  const target = body?.morphTargetDictionary?.[avatarAsset.smileMorph];
  // Unmodified source assets remain renderable in the private authoring viewer.
  if (!Number.isInteger(target)) return null;
  const strength = 1;
  body.morphTargetInfluences[target] = strength;
  return {
    ...body.userData.expression,
    type: 'closed-mouth-smile',
    morphTarget: avatarAsset.smileMorph,
    strength,
    sourceAssetUnchanged: false,
  };
}
