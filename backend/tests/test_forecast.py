from backend.forecast_eval import spatial, score


def test_iou_and_undefined_rates():
    assert spatial([1,1,0],[.7,.2,.9],.5)['iou']==1/3
    empty=spatial([0,0],[0,0],.5)
    for k in ['iou','precision','recall','f1','prAuc']:
        assert empty[k] is None
    assert empty['brier']==0
    assert score([dict(actual=[0],zero=[0])],'zero',.5)['skillVsNoSpread'] is None

