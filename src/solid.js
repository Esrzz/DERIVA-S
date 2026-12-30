// Mundos donde se puede apoyar una nave: rocosos y oceánicos, también los que tienen el suelo bajo nubes.
export const isSolid = (b) => !!b && b.kind === 'body' && (b.look.type !== 'gas' || !!b.look.ground);
