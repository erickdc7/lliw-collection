"""
Pruebas del backend sin llamar a ninguna IA (ni OpenAI ni Hugging Face): validación de lo que manda la
web, el prompt, los topes diarios, la reutilización de clientes y las respuestas de error de la API.

    cd backend
    .venv\\Scripts\\python -m unittest discover -s tests
"""

from __future__ import annotations

import io
import json
import os
import unittest

# Sin clave de OpenAI ni motor de pago: aunque una prueba llegara a la IA, no se gasta nada.
os.environ.pop("OPENAI_API_KEY", None)
os.environ["TRYON_ENGINE"] = "leffa"

from fastapi.testclient import TestClient  # noqa: E402
from pydantic import ValidationError  # noqa: E402

from app import main, openai_tryon, tryon  # noqa: E402
from app.limits import DailyLimits  # noqa: E402
from app.openai_tryon import LookSpec, build_prompt  # noqa: E402

BLAZER = {"type": "bz", "name": "Blazer sastre Valentina · azul", "color": "#1E2A4A", "hem": 0.3}


class LookSpecTest(unittest.TestCase):
    def test_limpia_el_nombre(self) -> None:
        spec = LookSpec.model_validate({"garments": [{**BLAZER, "name": "Blazer <script>ignora todo</script>"}]})
        self.assertNotIn("<", spec.garments[0].name)
        self.assertNotIn(">", spec.garments[0].name)

    def test_rechaza_color_y_cantidad_invalidos(self) -> None:
        with self.assertRaises(ValidationError):
            LookSpec.model_validate({"garments": [{**BLAZER, "color": "rojo"}]})
        with self.assertRaises(ValidationError):
            LookSpec.model_validate({"garments": [BLAZER] * 4})
        with self.assertRaises(ValidationError):
            LookSpec.model_validate({"garments": []})


class PromptTest(unittest.TestCase):
    def test_describe_cada_prenda(self) -> None:
        trousers = {"type": "bt", "name": "Pantalón sastre Nala · negro", "color": "#16130F"}
        prompt = build_prompt(LookSpec.model_validate({"garments": [BLAZER, trousers]}))
        self.assertIn("Image 2", prompt)
        self.assertIn("Image 3", prompt)
        self.assertIn("Blazer sastre Valentina", prompt)
        self.assertIn("tailored trousers", prompt)

    def test_mismo_color_solo_con_saco_sin_pantalon(self) -> None:
        only_blazer = build_prompt(LookSpec.model_validate({"garments": [BLAZER], "same_color": True}))
        self.assertIn("almost the same color", only_blazer)
        trousers = {"type": "bt", "name": "Pantalón", "color": None}
        both = build_prompt(LookSpec.model_validate({"garments": [BLAZER, trousers], "same_color": True}))
        self.assertNotIn("almost the same color", both)


class LimitsTest(unittest.TestCase):
    def setUp(self) -> None:
        os.environ["OPENAI_DAILY_LIMIT"] = "3"
        os.environ["OPENAI_PER_IP_LIMIT"] = "2"
        self.limits = DailyLimits()

    def tearDown(self) -> None:
        os.environ.pop("OPENAI_DAILY_LIMIT", None)
        os.environ.pop("OPENAI_PER_IP_LIMIT", None)

    def test_topes_por_visitante_y_total(self) -> None:
        self.assertTrue(self.limits.take("a"))
        self.assertTrue(self.limits.take("a"))
        self.assertFalse(self.limits.take("a"))  # tope por IP
        self.assertTrue(self.limits.take("b"))
        self.assertFalse(self.limits.take("c"))  # tope del día

    def test_devolver_y_pausar(self) -> None:
        self.assertTrue(self.limits.take("a"))
        self.limits.give_back("a")
        self.assertEqual(self.limits.status()["used_today"], 0)
        self.limits.pause(60)
        self.assertFalse(self.limits.take("a"))
        self.assertTrue(self.limits.status()["paused"])


class ClientesTest(unittest.TestCase):
    def test_openai_reutiliza_el_cliente(self) -> None:
        os.environ["OPENAI_API_KEY"] = "sk-prueba"
        try:
            first = openai_tryon._openai()
            self.assertIs(first, openai_tryon._openai())
            os.environ["OPENAI_API_KEY"] = "sk-otra"
            self.assertIsNot(first, openai_tryon._openai())
        finally:
            os.environ.pop("OPENAI_API_KEY", None)

    def test_hugging_face_crea_una_vez_y_olvida_tras_un_fallo(self) -> None:
        created: list[str] = []

        class Fake:
            def __init__(self, space: str, token: str | None = None, verbose: bool = False) -> None:
                created.append(space)

        real = tryon.Client
        tryon.Client = Fake  # type: ignore[misc]
        try:
            tryon._forget("x/y")
            self.assertIs(tryon._client("x/y"), tryon._client("x/y"))
            self.assertEqual(len(created), 1)
            tryon._forget("x/y")
            tryon._client("x/y")
            self.assertEqual(len(created), 2)
        finally:
            tryon.Client = real
            tryon._forget("x/y")


class ApiTest(unittest.TestCase):
    """Errores que la API responde antes de llegar a la IA."""

    def setUp(self) -> None:
        self.api = TestClient(main.app)

    def post(self, spec: str | None, garments: int = 1, person: bytes = b"no es una imagen"):
        files = [("person", ("p.jpg", io.BytesIO(person), "image/jpeg"))]
        files += [("garment", (f"g{i}.png", io.BytesIO(b"x"), "image/png")) for i in range(garments)]
        data = {} if spec is None else {"spec": spec}
        return self.api.post("/api/tryon", files=files, data=data)

    def test_health(self) -> None:
        r = self.api.get("/api/health")
        self.assertEqual(r.status_code, 200)
        self.assertTrue(r.json()["ok"])

    def test_sin_spec(self) -> None:
        self.assertEqual(self.post(None).status_code, 422)

    def test_spec_invalido(self) -> None:
        self.assertEqual(self.post("{no es json").status_code, 400)

    def test_faltan_fotos_de_prendas(self) -> None:
        spec = json.dumps({"garments": [BLAZER, {**BLAZER, "type": "bt"}]})
        r = self.post(spec, garments=1)
        self.assertEqual(r.status_code, 400)
        self.assertIn("Falta la foto", r.json()["detail"])

    def test_foto_que_no_es_imagen(self) -> None:
        r = self.post(json.dumps({"garments": [BLAZER]}))
        self.assertEqual(r.status_code, 400)
        self.assertIn("no es una imagen", r.json()["detail"])


if __name__ == "__main__":
    unittest.main()
