import requests

from rest_framework.decorators import api_view, permission_classes
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework import status


# --------------------------------------------------
# USER PROFILE
# --------------------------------------------------

@api_view(['GET'])
@permission_classes([IsAuthenticated])
def user_profile(request):

    return Response({
        "message": "Authentication successful!",
        "username": request.user.username,
        "user_id": request.user.id
    })


# --------------------------------------------------
# HEAT RISK PREDICTION
# --------------------------------------------------

@api_view(['POST'])
@permission_classes([IsAuthenticated])
def predict_heat_risk(request):

    fastapi_url = "http://127.0.0.1:8000/predict"

    try:

        response = requests.post(
            fastapi_url,
            json=request.data,
            timeout=30
        )

        # Return FastAPI response
        try:
            result = response.json()

        except ValueError:

            return Response(
                {"error": "Invalid response from prediction service"},
                status=status.HTTP_502_BAD_GATEWAY
            )

        return Response(
            result,
            status=response.status_code
        )

    except requests.exceptions.ConnectionError:

        return Response(
            {"error": "Unable to connect to HeatGuard prediction service"},
            status=status.HTTP_503_SERVICE_UNAVAILABLE
        )

    except requests.exceptions.Timeout:

        return Response(
            {"error": "Prediction service timed out"},
            status=status.HTTP_504_GATEWAY_TIMEOUT
        )

    except requests.exceptions.RequestException as e:

        return Response(
            {"error": str(e)},
            status=status.HTTP_502_BAD_GATEWAY
        )