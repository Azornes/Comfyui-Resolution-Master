"""Diagnostic-only V3 intermediate UI output; never installed in production."""
from comfy_api.latest import ComfyExtension, io


class WWRFeedbackProbe(io.ComfyNode):
    @classmethod
    def define_schema(cls):
        return io.Schema(
            node_id="WWRFeedbackProbe",
            category="testing",
            inputs=[
                io.Latent.Input("latent"),
                io.Int.Input("marker", default=0, min=0, max=1024),
            ],
            outputs=[io.Latent.Output("latent")],
            has_intermediate_output=True,
        )

    @classmethod
    def execute(cls, latent, marker):
        # Consume the actual ResolutionMaster result without repeating its
        # model resolver or creating a second tensor.
        return io.NodeOutput(latent, ui={"wwr_probe": [{
            "marker": marker,
            "shape": list(latent["samples"].shape),
            "spatial": latent.get("downscale_ratio_spacial"),
            "temporal": latent.get("downscale_ratio_temporal"),
        }]})


class WWRFeedbackExtension(ComfyExtension):
    async def get_node_list(self):
        return [WWRFeedbackProbe]


async def comfy_entrypoint():
    return WWRFeedbackExtension()
