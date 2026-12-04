import { convertToTexture, Fn, mix, nodeObject, uniform, uv, vec2, vec4, If, Loop, TWO_PI, cos, sin, rand, premultiplyAlpha, unpremultiplyAlpha } from 'three/tsl'
import { Node } from 'three/webgpu'

class CheapDOFNode extends Node
{
	static get type()
	{
		return 'CheapDOFNode'
	}

	constructor(textureNode)
	{
		super('vec4')

		this.textureNode = textureNode
		this.size = uniform(2)
		this.separation = uniform(1.25)
		this.start = uniform(0.2)
		this.end = uniform(0.5)

		this.repeats = uniform(10) // [world patch] his 25 taps per pixel cost too much on laptop GPUs
		this.amount = uniform(0.003)
	}

	setup()
	{
		const outputNode = Fn( () =>
		{
			// Strength
			const strength = uv().y.sub(0.5).abs().smoothstep(this.start, this.end)
			// return vec4(vec3(strength), 1)

			// hashBlur: from three.js, MIT, Copyright © 2010-2026 three.js authors (https://github.com/mrdoob/three.js/blob/dev/LICENSE)
			// Hash blur: three's hashBlur (examples/jsm/tsl/display/hashBlur.js), the same taps, but [world patch] only where
			// the blur shows: the middle band (strength 0, about 40% of the screen) skips its taps. The taps read level 0
			// (the pass has no mipmaps, so it is what a plain sample reads) because a branch may not take derivatives.
			const amount = strength.mul(this.amount)
			const blurOutput = vec4(0).toVar()
			If(strength.greaterThan(0), () =>
			{
				const target = uv()
				Loop({ start: 0., end: this.repeats, type: 'float' }, ({ i }) =>
				{
					const angle = i.div(this.repeats).mul(TWO_PI).toConst()
					const q = vec2(cos(angle), sin(angle)).mul(rand(vec2(i, target.x.add(target.y))).add(amount))
					blurOutput.addAssign(premultiplyAlpha(this.textureNode.sample(target.add(q.mul(amount))).level(0)))
				})
				blurOutput.assign(unpremultiplyAlpha(blurOutput.div(this.repeats)))
			})

			// // Box blur
			// const blurOutput = boxBlur(this.textureNode, {
			// 	size: this.size,
			// 	separation: this.separation
			// })

			// return blurOutput

			return mix(this.textureNode, blurOutput, strength)
		} )()

		return outputNode
	}
}

export default CheapDOFNode

export const cheapDOF = (node) => nodeObject(new CheapDOFNode(convertToTexture(node)))