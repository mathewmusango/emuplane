"""The catalogue page has to answer a hard refresh: the server hands the SPA every deep link."""

from __future__ import annotations


def test_the_service_catalogue_survives_a_hard_refresh(control):
    assert "/services/catalogue" in control.SPA_ROUTES


def test_ec2_has_a_resource_list(control):
    # The EC2 page was offered by the menu and answered `unknown service`; the browse is what makes it a page.
    assert "ec2" in control.BROWSE_SERVICES
