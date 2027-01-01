# STITCH OS

Build an independent, offline-first Windows 10 and 11 x64 workspace for professional embroidery design, digitizing, simulation and production. A designer should be able to work from original geometry or artwork and intervene manually throughout processing.

The long-term workflow moves from image preparation through vectorization, shape analysis, manual or automatic digitizing, stitch generation, optimization, fabric adjustments, quality checks and realistic simulation to machine export and production tracking. Changes should preserve source material and allow reproducible regeneration.

Study documented workflows from established illustration and embroidery tools. Use public specifications, independent implementations and appropriately licensed components. Never copy proprietary code, assets, branding or interface layouts. Core workflows must operate locally without paid services.

The current foundation includes the development dashboard, local runtime, [embroidery data model](EMBROIDERY_DATA_MODEL.md), [geometry engine](GEOMETRY_ENGINE.md), [running stitches](RUNNING_STITCH_ENGINE.md), [satin stitches](SATIN_STITCH_ENGINE.md), [Tatami fill](TATAMI_FILL_ENGINE.md) and [stitch sequencing](STITCH_SEQUENCE_ENGINE.md). Consult the [roadmap](DEVELOPMENT_ROADMAP.md) for future capability and the [status record](DEVELOPMENT_STATUS.md) for tested behavior.

## Destination

A user brings an image, a logo, text, a design or a written idea, and STITCH OS helps with every stage up to a file a machine can sew. It should serve a person with a home machine, a clothing designer, an embroidery shop and a factory.

This section lists the full ambition. None of it is a claim of current support. The [execution order](DEVELOPMENT_ROADMAP.md#execution-order) decides when each part is built.

Take the functions that embroidery work needs from each kind of software. Replacing a general photo editor or illustration program is not a goal.

| Reference | Function needed here | Phase |
| --- | --- | --- |
| Illustrator, CorelDRAW | Draw and edit vector shapes | 02, 04 |
| Photoshop | Prepare an image for digitizing | 03 |
| Hatch | Automatic digitizing and lettering | 05, 06 |
| Wilcom EmbroideryStudio | Professional digitizing and production | 02, 05 to 09, 14 |
| Ink/Stitch | Stitch generation | 06 |
| CLO 3D | Preview on fabric and garments | 10 |
| AI tools | Artwork from ideas | 11 |

### Workspaces and modes

| Workspace | Purpose | Phase |
| --- | --- | --- |
| Design Studio | Create and edit designs | 02 to 04 |
| Digitizing Studio | Turn designs into stitches | 02, 05 to 09 |
| Simulation Studio | Preview the embroidery and product | 10 |
| Machine Studio | Machine settings and export | 12 |
| AI Studio | Generate artwork and analyze images | 11 |
| Production Studio | Costs, orders and batches | 14 |

Add a workspace only when it has working functions. Professional mode is the current editor. Beginner mode starts with the guided flow in Step 5.7. Industrial mode starts with Phase 14.

### Coverage

| Area | Target | Phase |
| --- | --- | --- |
| Products | Streetwear, luxury and sportswear, headwear, traditional clothing, footwear, leather goods, uniforms, badges, home textile, hospitality, automotive, accessories, gifts and haute couture | Product presets follow 07 and 12 |
| Stable fabrics | Cotton, polyester, denim, linen, wool | 07 |
| Stretch fabrics | Jersey, lycra | 07 |
| Pile fabrics | Fleece, velvet, toweling | 07 |
| Delicate fabrics | Silk, satin, chiffon, organza, crêpe | 07 |
| Leather and open fabrics | Leather, faux leather, mesh | 07 |
| Standard stitches | Running, Triple Running, Satin, Tatami and Manual exist. Zigzag, E-stitch, Bean repeats and cross stitch are planned. | 01, 02, 06 |
| Decorative fills | Contour, radial, spiral, gradient, stippling and motifs | 06 |
| Advanced techniques | 3D puff, appliqué, photo stitch, thread painting, freestanding lace, cutwork, embossed and multi-layer | 13 |
| Specialized techniques | Chenille, sequin, cording, beading, chain stitch, metallic thread, ribbon, soutache and laser-cut appliqué | 13 |
| Machine formats | DST exists. Planned: PES and PEC, JEF and SEW, EXP, VP3 and HUS, XXX, U01, TBF. | 12 |

Final compatibility depends on the machine model and version. No software can guarantee that every design sews well on every fabric.

### Test library

Use the same designs in every phase so that progress is comparable. Draw them for the project or use material with a suitable license. The repository is public, so never add customer artwork or real club and brand logos.

| Set | Designs | First used |
| --- | --- | --- |
| A | Minimalist logo, Arabic calligraphy, traditional Moroccan ornament, patch | 4.6 |
| B | Luxury fashion logo, streetwear gothic design, invented football emblem, geometric pattern, floral embroidery | Phases 05 and 06 |
| C | Japanese dragon, large jacket back, 3D puff cap lettering | Phases 08, 09 and 13 |
| D | Animal portrait, human portrait | Phase 13 |

Keep for each design the source, the target size, the expected colors and shapes, and photos once it has been sewn.
