"""Keep printed component labels legible through 90/180/270 degree turns."""
import pathlib
import sys
import unittest

ROOT=pathlib.Path(__file__).resolve().parents[1]
sys.path.insert(0,str(ROOT/"tools"))
import circuit_atlas as atlas

class UprightArtworkTests(unittest.TestCase):
    def test_original_vector_label_follows_position_but_not_rotation(self):
        led=atlas.PARTS["led"]
        label=next(shape for shape in led["art"] if shape["tag"]=="text")
        for degrees in (90,180,270):
            with self.subTest(degrees=degrees):
                svg=atlas._render_art_shape(label,{"rotation":degrees},led)
                self.assertIn(f'rotate({-degrees} {label["attrs"]["x"]} {label["attrs"]["y"]})',svg)
        self.assertNotIn('rotate(',atlas._render_art_shape(label,{"rotation":0},led))

    def test_manufacturer_art_keeps_its_authored_rotation(self):
        board=atlas.PARTS["uno-r3-populated"]
        label=next(shape for shape in board["art"] if shape["tag"]=="text")
        self.assertEqual(atlas._render_art_shape(label,{"rotation":180},board),
                         atlas._svg_element(label))

    def test_regression_for_real_rotated_example(self):
        data={"version":1,"components":[{"id":"led1","type":"led","x":60,"y":60,
            "rotation":180}],"connections":[]}
        svg=atlas.render(data)
        self.assertIn('rotate(-180 8 13)',svg)
        self.assertIn('rotate(-180 74 13)',svg)
        self.assertIn('circuit-atlas-document',svg)
        self.assertEqual(atlas.extract_svg(svg),data)

if __name__=="__main__":
    unittest.main()
