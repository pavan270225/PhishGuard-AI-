"""Pytest configuration with pyzbar mock for testing without system libzbar"""
import sys
from unittest.mock import MagicMock

# Mock pyzbar before any imports
mock_pyzbar = MagicMock()
mock_pyzbar.decode = MagicMock(return_value=[])
mock_pyzbar.ZBarSymbol = MagicMock()
mock_pyzbar.ZBarSymbol.QRCODE = "QRCODE"

sys.modules['pyzbar'] = mock_pyzbar
sys.modules['pyzbar.pyzbar'] = mock_pyzbar
sys.modules['pyzbar.wrapper'] = MagicMock()
sys.modules['pyzbar.zbar_library'] = MagicMock()